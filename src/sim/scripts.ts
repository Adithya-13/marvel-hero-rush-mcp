import {
  addMod,
  ask,
  attach,
  base,
  battle,
  at,
  coverUnit,
  def,
  discardFromHand,
  draw,
  findUnit,
  freePlaces,
  freeSlots,
  isBot,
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
  putUnit,
  range,
  relocate,
  retreatUnit,
  say,
  setFaceDown,
  setTopOfDeck,
  short,
  swapFromHand,
  takeFromHand,
  takeFromRetreat,
  takeFromVoid,
  targetable,
  total,
  traitHas,
  uniqueAllows,
  unitName,
  emit,
  type AutoEffect,
  type Script,
  type Source,
  type Trigger,
} from "./engine.js";
import { BASE_LIMIT, isBattle, isWing, other, placeLabel, type Card, type Game, type GameEvent, type Side, type Steps, type Unit } from "./model.js";

const foes = (g: Game, s: Source): Unit[] => battle(g, other(s.side));
const hittable = (g: Game, s: Source, units: Unit[]): Unit[] => units.filter((u) => targetable(g, s, u));
const baseFull = (g: Game, side: Side): boolean => base(g, side).length >= BASE_LIMIT;
const kickPrompt = (g: Game, s: Source, prompt: string): string => (baseFull(g, other(s.side)) ? `${prompt} BASE-nya penuh, jadi masuk RETREAT.` : prompt);
const kickToBase = (g: Game, s: Source, unit: Unit): "BASE" | "RETREAT" => {
  if (baseFull(g, unit.side)) {
    retreatUnit(g, unit, "effect", s.side);
    return "RETREAT";
  }
  relocate(g, unit, "BASE");
  return "BASE";
};
const self = (s: Source, ev: GameEvent): boolean => "uid" in ev && ev.uid === s.card.uid;
const entered = (s: Source, ev: GameEvent): boolean => ev.type === "enter" && ev.uid === s.card.uid;
const called = (s: Source, ev: GameEvent): boolean => ev.type === "enter" && ev.uid === s.card.uid && ev.byCall;
const graveWith = (g: Game, side: Side, test: (c: Card) => boolean): Card[] => player(g, side).retreat.filter(test);
const purple = (g: Game, s: Source): Card[] => graveWith(g, s.side, (c) => def(g, c).color === "purple");
const cabal = (g: Game, s: Source): Card[] => graveWith(g, s.side, (c) => traitHas(g, c, "The Cabal"));
const pruneValue = (g: Game, c: Card): number => (["SD06-014", "SD06-016", "SD06-015"].includes(c.no) ? 9 : 3 - def(g, c).power / 3000);

function* prunePurple(g: Game, s: Source): Steps {
  const card = yield* pickCard(g, s, "Pindahkan kartu Ungu mana dari RETREAT ke VOID?", purple(g, s), (c) => pruneValue(g, c));
  if (card) pruneFromRetreat(g, card, s.side);
}
function* pruneCabal(g: Game, s: Source): Steps {
  const card = yield* pickCard(g, s, "Pindahkan kartu The Cabal mana dari RETREAT ke VOID?", cabal(g, s), (c) => pruneValue(g, c));
  if (card) pruneFromRetreat(g, card, s.side);
}
function* pruneAny(g: Game, s: Source): Steps {
  const card = yield* pickCard(g, s, "Pindahkan kartu mana dari RETREAT ke VOID?", player(g, s.side).retreat, (c) => pruneValue(g, c));
  if (card) pruneFromRetreat(g, card, s.side);
}
const cutHint = (g: Game, cut: number) => (u: Unit): number => (power(g, u) <= cut ? 10 + power(g, u) / 1000 : power(g, u) / 1000 + (u.place === "FRONT" ? 0.5 : 0));
function* weaken(g: Game, s: Source, amount: number): Steps {
  const unit = yield* pickUnit(g, s, `Siapa yang Power-nya dikurangi ${amount}?`, foes(g, s), cutHint(g, amount));
  if (unit) addMod(g, unit, "power", -amount, s.side);
}
function* sendToRetreat(g: Game, s: Source, units: Unit[]): Steps {
  const unit = yield* pickUnit(g, s, "Siapa yang masuk RETREAT?", units, (u) => power(g, u) / 1000 + range(g, u));
  if (unit) retreatUnit(g, unit, "effect", s.side);
}
function* bringToField(g: Game, side: Side, card: Card, battleOnly: boolean, lift: (g: Game, card: Card) => void): Steps {
  const places = battleOnly ? freeSlots(g, side) : freePlaces(g, side);
  if (places.length === 0) return;
  const place = yield* pickPlace(g, side, card, places);
  lift(g, card);
  putUnit(g, side, card, place, false);
}

const worthIt = (useful: boolean): number => (useful ? 1 : -1);
const stillThere = (g: Game, unit: Unit): Unit | undefined => (findUnit(g, unit.card.uid) === unit ? unit : undefined);
const vanilla: Script = {};
const doomCards = (g: Game, side: Side): number =>
  total(player(g, side).units.map((u) => (u.faceDown ? 0 : [u.card, ...u.attached].filter((c) => nameHas(g, c, "Doom")).length)));
const attachedSelf = (s: Source): Unit | null => (s.attached ? s.unit : null);
const powerIf = (zone: AutoEffect["zone"], mods: AutoEffect["mods"]): AutoEffect => ({ zone, mods });
const mill: Pick<Trigger, "can"> = { can: (g, s) => player(g, s.side).deck.length > 1 };

const bots = (g: Game, cards: Card[]): Card[] => cards.filter((c) => isBot(g, c));
const doomHosts = (g: Game, side: Side): Unit[] => player(g, side).units.filter((u) => !u.faceDown && nameHas(g, u.card, "Doctor Doom"));
const attachHint = (g: Game) => (c: Card): number =>
  ({ "BP02-076": 9, "BP02-036": 8, "BP02-082": 7, "BP02-083": 5, "BP02-091": 4, "BP02-092": 4, "BP02-093": 3, "BP02-077": -5 })[c.no] ?? def(g, c).power / 5000;

export const SCRIPTS: ReadonlyMap<string, Script> = new Map<string, Script>([
  ["SD03-012", vanilla],
  ["SD03-013", vanilla],
  ["SD03-014", { keywords: ["COUNTER"] }],
  ["BP01-063", {
    triggers: [{
      zone: "HAND",
      on: "powerMinus",
      optional: "Power karakter lu turun. Buang Loki ini dari tangan ke VOID buat nge-VOID 1 karakter lawan Power 3500 ke bawah?",
      hint: () => 1,
      when: (_g, s, ev) => ev.type === "powerMinus" && ev.side === s.side && isBattle(ev.place),
      can: (g, s) => hittable(g, s, foes(g, s)).some((u) => power(g, u) <= 3500),
      *run(g, s) {
        pruneFromHand(g, s.card);
        const unit = yield* pickUnit(g, s, "Siapa yang masuk VOID?", foes(g, s).filter((u) => power(g, u) <= 3500), (u) => power(g, u) / 1000 + range(g, u));
        if (unit) pruneUnit(g, unit, s.side);
      },
    }],
  }],
  ["BP01-066", {
    triggers: [{
      zone: "HAND",
      on: "retreated",
      optional: "Karakter Human lu kalah. Buang Captain America ini dari tangan ke VOID buat balikin karakter itu?",
      hint: () => 1,
      when: (g, s, ev) =>
        ev.type === "retreated" && ev.side === s.side && ev.card.owner === s.side && isBattle(ev.from) && ev.level <= 4 && traitHas(g, ev.card, "Human") &&
        (ev.reason === "fight" || (ev.reason === "effect" && ev.by !== s.side)),
      can: (g, s, ev) => ev.type === "retreated" && player(g, s.side).retreat.some((c) => c.uid === ev.card.uid) && freePlaces(g, s.side).length > 0 && uniqueAllows(g, s.side, ev.card),
      *run(g, s, ev) {
        if (ev.type !== "retreated") return;
        pruneFromHand(g, s.card);
        yield* bringToField(g, s.side, ev.card, false, takeFromRetreat);
      },
    }],
  }],
  ["BP01-077", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      when: (_g, s, ev) => called(s, ev),
      *run(g, s) {
        draw(g, s.side, 1);
        setTopOfDeck(g, s.side);
      },
    }],
  }],
  ["BP01-082", {
    autos: [powerIf("BATTLE", (g, s) => foes(g, s).filter((u) => u.place === "FRONT" && traitHas(g, u.card, "Human")).map((target) => ({ target, stat: "power", op: "add", value: -500 })))],
  }],
  ["BP01-088", {
    autos: [powerIf("BATTLE", (g, s) => (s.unit && !s.attached && foes(g, s).some((u) => power(g, u) >= 5000) ? [{ target: s.unit, stat: "range", op: "add", value: 3 }] : []))],
  }],
  ["BP01-090", {
    actions: [{
      zone: "HAND",
      label: "buang dari tangan ke VOID, lewati Battle Phase, kurangi Power 1 karakter lawan sebesar total Power BATTLE lu",
      can: (g, s) => battle(g, s.side).length > 0 && hittable(g, s, foes(g, s)).length > 0,
      hint: () => -5,
      *run(g, s) {
        pruneFromHand(g, s.card);
        g.state.skipBattle = true;
        yield* weaken(g, s, total(battle(g, s.side).map((u) => power(g, u))));
      },
    }],
  }],
  ["BP02-086", {
    keywords: ["UNIQUE"],
    lockLevelSix: true,
    triggers: [{
      zone: "BASE",
      on: "turnStart",
      optional: "Taruh 1 Mutant dari RETREAT ke atas deck?",
      hint: () => 1,
      when: (_g, s, ev) => ev.type === "turnStart" && ev.side === s.side,
      can: (g, s) => graveWith(g, s.side, (c) => traitHas(g, c, "Mutant")).length > 0,
      *run(g, s) {
        const card = yield* pickCard(g, s, "Mutant mana yang balik ke atas deck?", graveWith(g, s.side, (c) => traitHas(g, c, "Mutant")), (c) => def(g, c).level);
        if (!card) return;
        takeFromRetreat(g, card);
        player(g, s.side).deck.unshift(card);
        say(g, s.side, "effect", `${short(g, card)} balik ke atas deck`, { cards: [card.no], act: "→ atas deck" });
      },
    }],
  }],
  ["BP02-095", {
    keywords: ["BLOCK"],
    autos: [powerIf("BATTLE", (g, s) => {
      const held = player(g, s.side).hand.length;
      if (!s.unit || s.attached || held > 5) return [];
      return g.state.active === s.side ? [{ target: s.unit, stat: "range", op: "add", value: held }] : [{ target: s.unit, stat: "power", op: "add", value: held * 1000 }];
    })],
  }],
  ["BP02-096", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Buang karakter Lv2 ke bawah dari tangan ke VOID buat ngurangin Power lawan 1000 per R kartu itu?",
      hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).length > 0),
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => player(g, s.side).hand.some((c) => def(g, c).level <= 2),
      miss: () => "nggak ada kartu Lv2 ke bawah di tangan",
      *run(g, s) {
        const card = yield* pickCard(g, s, "Kartu Lv2 ke bawah mana yang dibuang ke VOID?", player(g, s.side).hand.filter((c) => def(g, c).level <= 2), (c) => def(g, c).range);
        if (!card) return;
        pruneFromHand(g, card);
        yield* weaken(g, s, def(g, card).range * 1000);
      },
    }],
  }],
  ["BP02-098", {
    autos: [powerIf("BACK", (g, s) => {
      if (!s.unit || s.attached) return [];
      const front = at(g, other(s.side), "FRONT");
      return [{ target: s.unit, stat: "power", op: "add", value: -1500 }, ...(front ? [{ target: front, stat: "range", op: "set", value: 0 } as const] : [])];
    })],
  }],
  ["BP02-100", {
    autos: [powerIf("BACK", (g, s) => {
      const back = at(g, other(s.side), "BACK");
      return back ? [{ target: back, stat: "power", op: "add", value: -500 * graveWith(g, s.side, (c) => traitHas(g, c, "Human")).length }] : [];
    })],
  }],
  ["SD03-001", {
    keywords: ["COUNTER"],
    triggers: [{
      zone: "FIELD",
      on: "enter",
      when: (_g, s, ev) => entered(s, ev),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Tiru Power karakter lawan yang mana?", player(g, other(s.side)).units.filter((u) => !u.faceDown), (u) => power(g, u));
        if (unit && s.unit) addMod(g, s.unit, "power", power(g, unit), s.side);
      },
    }],
  }],
  ["SD03-002", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => hittable(g, s, foes(g, s)).some((u) => isWing(u.place) && level(g, u) <= 4),
      miss: () => "nggak ada WING lawan Lv4 ke bawah",
      *run(g, s) {
        const unit = yield* pickUnit(g, s, kickPrompt(g, s, "Karakter WING lawan mana yang dipindah ke BASE?"), foes(g, s).filter((u) => isWing(u.place) && level(g, u) <= 4), (u) => power(g, u));
        if (!unit) return;
        if (kickToBase(g, s, unit) === "BASE" && base(g, other(s.side)).length >= 4) coverUnit(g, unit);
      },
    }],
  }],
  ["SD03-006", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "BATTLE",
      label: "buang 2 kartu teratas deck, lalu ambil 1 kartu",
      times: 1,
      can: (g, s) => !s.attached && player(g, s.side).deck.length > 3,
      hint: (g, s) => (player(g, s.side).deck.length > 12 ? 12 : -3),
      *run(g, s) {
        if (millTop(g, s.side, 2) === 2) draw(g, s.side, 1);
      },
    }],
  }],
  ["SD03-008", {
    actions: [{
      zone: "BATTLE",
      label: "masukkan 1 kartu tertutup dari BASE ke RETREAT, 1 karakter BATTLE dapat Power +500",
      times: 2,
      can: (g, s) => !s.attached && base(g, s.side).some((u) => u.faceDown),
      hint: () => -1,
      *run(g, s) {
        const hidden = yield* pickFaceDown(g, s.side, base(g, s.side).filter((u) => u.faceDown));
        if (!hidden) return;
        retreatUnit(g, hidden, "effect", s.side);
        const unit = yield* pickUnit(g, s, "Siapa yang dapat Power +500?", battle(g, s.side), (u) => power(g, u));
        if (unit) addMod(g, unit, "power", 500, s.side);
      },
    }],
  }],
  ["SD03-011", {
    autos: [
      powerIf("FRONT", (g, s) => foes(g, s).filter((u) => isWing(u.place)).map((target) => ({ target, stat: "power", op: "add", value: -1000 }))),
      powerIf("WING", (g, s) => foes(g, s).filter((u) => u.place === "FRONT").map((target) => ({ target, stat: "power", op: "add", value: -500 }))),
    ],
  }],
  ["SD03-015", {
    triggers: [{
      zone: "HAND",
      on: "attack",
      optional: "Karakter Lv3 lawan nyerang. Buang Captain America ini dari tangan ke VOID buat masukin penyerangnya ke RETREAT?",
      hint: () => 1,
      when: (g, s, ev) => {
        if (ev.type !== "attack" || ev.side === s.side) return false;
        const attacker = stillThere(g, ev.unit);
        const sum = (side: Side): number => total(battle(g, side).map((u) => level(g, u)));
        return attacker !== undefined && level(g, attacker) === 3 && sum(s.side) < sum(other(s.side));
      },
      can: (g, s, ev) => {
        const attacker = ev.type === "attack" ? stillThere(g, ev.unit) : undefined;
        return attacker !== undefined && targetable(g, s, attacker);
      },
      *run(g, s, ev) {
        pruneFromHand(g, s.card);
        const attacker = ev.type === "attack" ? stillThere(g, ev.unit) : undefined;
        if (attacker) retreatUnit(g, attacker, "effect", s.side);
      },
    }],
  }],
  ["SD03-016", {
    autos: [powerIf("FIELD", (_g, s) => (s.attached && s.unit ? [{ target: s.unit, stat: "range", op: "set", value: 1 }] : []))],
    triggers: [{
      zone: "HAND",
      on: "attacked",
      optional: "Karakter biru lu diserang. Pasang Ant-Man ke penyerang, R-nya jadi 1?",
      hint: (g, _s, ev) => {
        const attacker = ev.type === "attacked" ? stillThere(g, ev.attacker) : undefined;
        return attacker && attacker.place !== "FRONT" ? 2 : -1;
      },
      when: (g, s, ev) => {
        const hit = ev.type === "attacked" && ev.side === s.side ? findUnit(g, ev.uid) : undefined;
        return hit !== undefined && def(g, hit.card).color === "blue";
      },
      can: (g, s, ev) => {
        const attacker = ev.type === "attacked" ? stillThere(g, ev.attacker) : undefined;
        return attacker !== undefined && targetable(g, s, attacker);
      },
      *run(g, s, ev) {
        const attacker = ev.type === "attacked" ? stillThere(g, ev.attacker) : undefined;
        if (!attacker) return;
        takeFromHand(g, s.card);
        attach(g, s.card, attacker);
      },
    }],
  }],
  ["SD06-001", {
    keywords: ["UNIQUE", "ONSLAUGHT"],
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      optional: "Pindahkan 1 kartu Ungu dari RETREAT ke VOID buat masukin 1 karakter lawan Lv4 ke bawah ke RETREAT?",
      hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).some((u) => level(g, u) <= 4)),
      when: (_g, s, ev) => called(s, ev),
      can: (g, s) => purple(g, s).length > 0,
      miss: () => "nggak ada kartu Ungu di RETREAT",
      *run(g, s) {
        yield* prunePurple(g, s);
        yield* sendToRetreat(g, s, foes(g, s).filter((u) => level(g, u) <= 4));
      },
    }],
  }],
  ["SD06-004", {
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      optional: "Pindahkan 1 kartu Ungu dari RETREAT ke VOID buat ngurangin Power lawan (1000, atau 2000 kalau kartu ini di FRONT)?",
      hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).length > 0),
      when: (_g, s, ev) => called(s, ev),
      can: (g, s) => purple(g, s).length > 0,
      miss: () => "nggak ada kartu Ungu di RETREAT",
      *run(g, s) {
        yield* prunePurple(g, s);
        yield* weaken(g, s, s.unit?.place === "FRONT" ? 2000 : 1000);
      },
    }],
  }],
  ["SD06-008", {
    actions: [{
      zone: "BATTLE",
      label: "pindahkan 1 The Cabal dari RETREAT ke VOID, 1 karakter lawan Power -500",
      times: 1,
      can: (g, s) => !s.attached && cabal(g, s).length > 0,
      hint: (g, s) => (hittable(g, s, foes(g, s)).length > 0 || cabal(g, s).some((c) => c.no === "SD06-014") ? 25 : -2),
      *run(g, s) {
        yield* pruneCabal(g, s);
        yield* weaken(g, s, 500);
      },
    }],
  }],
  ["SD06-011", {
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      optional: "Buang 1 kartu teratas deck buat ngurangin Power 1 karakter lawan 1000?",
      hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).length > 0),
      when: (_g, s, ev) => entered(s, ev),
      ...mill,
      *run(g, s) {
        millTop(g, s.side, 1);
        yield* weaken(g, s, 1000);
      },
    }],
  }],
  ["SD06-012", {
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      optional: "Buang 1 kartu teratas deck buat mindahin 1 karakter lawan Lv3 ke bawah ke BASE-nya?",
      hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).some((u) => level(g, u) <= 3)),
      when: (_g, s, ev) => entered(s, ev),
      ...mill,
      *run(g, s) {
        millTop(g, s.side, 1);
        const unit = yield* pickUnit(g, s, kickPrompt(g, s, "Siapa yang dipindah ke BASE?"), foes(g, s).filter((u) => level(g, u) <= 3), (u) => power(g, u));
        if (unit) kickToBase(g, s, unit);
      },
    }],
  }],
  ["SD06-014", {
    triggers: [{
      zone: "VOID",
      on: "void",
      when: (_g, s, ev) => ev.type === "void" && ev.card.uid === s.card.uid && ev.from === "RETREAT" && ev.by === s.side,
      *run(g, s) {
        draw(g, s.side, 1);
        const card = yield* pickCard(g, s, "Buang kartu mana dari tangan?", player(g, s.side).hand, (c) => -def(g, c).power / 1000 + (def(g, c).level > 4 ? 2 : 0), "discard");
        if (card) discardFromHand(g, card);
      },
    }],
  }],
  ["SD06-016", {
    triggers: [{
      zone: "VOID",
      on: "void",
      optional: "Taruh 1 The Cabal Lv2 ke bawah dari VOID ke BATTLE?",
      when: (_g, s, ev) => ev.type === "void" && ev.card.uid === s.card.uid && ev.from === "RETREAT" && ev.by === s.side,
      can: (g, s) => freeSlots(g, s.side).length > 0 && player(g, s.side).void.some((c) => def(g, c).level <= 2 && traitHas(g, c, "The Cabal")),
      *run(g, s) {
        const card = yield* pickCard(g, s, "Kartu mana yang ditaruh ke BATTLE?", player(g, s.side).void.filter((c) => def(g, c).level <= 2 && traitHas(g, c, "The Cabal")), (c) => def(g, c).power);
        if (!card) return;
        yield* bringToField(g, s.side, card, true, takeFromVoid);
      },
    }],
  }],
  ["SD06-017", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Buang 1 kartu teratas deck, lalu boleh ambil 1 The Cabal dari RETREAT ke tangan?",
      when: (_g, s, ev) => entered(s, ev),
      ...mill,
      *run(g, s) {
        millTop(g, s.side, 1);
        const card = yield* pickCard(g, s, "The Cabal mana yang diambil?", cabal(g, s), (c) => def(g, c).power, "target", "Nggak ambil");
        if (!card) return;
        takeFromRetreat(g, card);
        player(g, s.side).hand.push(card);
        say(g, s.side, "effect", `${short(g, card)} balik ke tangan`, { cards: [card.no], act: "→ tangan" });
      },
    }],
  }],
  ["PB02-012", {
    triggers: [{
      zone: "BATTLE",
      on: "attack",
      once: true,
      optional: "Pindahkan 1 kartu dari RETREAT ke VOID, target serangan Power -2000?",
      hint: (g, s, ev) => worthIt(ev.type === "attack" && hittable(g, s, foes(g, s)).some((u) => u.place === ev.target)),
      when: (_g, s, ev) => self(s, ev) && !s.attached,
      can: (g, s) => player(g, s.side).retreat.length > 0,
      *run(g, s, ev) {
        yield* pruneAny(g, s);
        const target = ev.type === "attack" ? at(g, other(s.side), ev.target) : undefined;
        if (target && targetable(g, s, target)) addMod(g, target, "power", -2000, s.side);
      },
    }],
  }],
  ["PB02-015", {
    actions: [{
      zone: "FIELD",
      label: "pindahkan 1 kartu dari RETREAT ke VOID, 1 karakter Lv -1",
      times: 1,
      can: (g, s) => !s.attached && player(g, s.side).retreat.length > 0,
      hint: () => -2,
      *run(g, s) {
        yield* pruneAny(g, s);
        const unit = yield* pickUnit(g, s, "Siapa yang Lv-nya turun 1?", g.state.players.flatMap((p) => p.units).filter((u) => !u.faceDown), (u) => (u.side === s.side ? -1 : level(g, u) === 4 ? 3 : 1));
        if (unit) addMod(g, unit, "level", -1, s.side);
      },
    }],
  }],
  ["BP02-032", {
    keywords: ["UNIQUE"],
    autos: [powerIf("BASE", (_g, s) => (s.unit && !s.attached ? [{ target: s.unit, stat: "level", op: "add", value: 2 }] : []))],
    actions: [{
      zone: "FIELD",
      label: "pasang 1 Doombot dari tangan ke Doctor Doom, lalu ambil 1 kartu",
      times: 1,
      counter: true,
      can: (g, s) => !s.attached && player(g, s.side).hand.some((c) => nameHas(g, c, "Doombot") && uniqueAllows(g, s.side, c)) && doomHosts(g, s.side).length > 0,
      hint: () => 30,
      *run(g, s) {
        const card = yield* pickCard(g, s, "Doombot mana yang dipasang?", player(g, s.side).hand.filter((c) => nameHas(g, c, "Doombot") && uniqueAllows(g, s.side, c)), attachHint(g));
        const host = yield* pickUnit(g, s, "Pasang ke Doctor Doom mana?", doomHosts(g, s.side), (u) => (u.place === "BASE" ? 0 : 5) + def(g, u.card).power / 1000);
        if (!card || !host) return;
        takeFromHand(g, card);
        attach(g, card, host);
        draw(g, s.side, 1);
      },
    }],
  }],
  ["BP02-036", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Taruh kartu teratas deck tertutup ke BASE, lalu 1 karakter lawan Power -2000?",
      hint: () => 1,
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => base(g, s.side).length < BASE_LIMIT && player(g, s.side).deck.length > 1,
      miss: (g, s) => (base(g, s.side).length < BASE_LIMIT ? "deck tinggal 1 kartu" : "BASE lu penuh"),
      *run(g, s) {
        if (setTopOfDeck(g, s.side)) yield* weaken(g, s, 2000);
      },
    }],
  }],
  ["BP02-071", {
    keywords: ["UNIQUE"],
    autos: [powerIf("FIELD", (_g, s) => (s.unit && !s.attached ? (["level", "range"] as const).map((stat) => ({ target: s.unit as Unit, stat, op: "add", value: s.unit?.attached.length ?? 0 })) : []))],
    actions: [{
      zone: "BATTLE",
      label: "pasang 1 Doombot atau Buster dari tangan ke kartu ini",
      times: 1,
      counter: true,
      can: (g, s) => !s.attached && bots(g, player(g, s.side).hand).some((c) => uniqueAllows(g, s.side, c)),
      hint: () => 30,
      *run(g, s) {
        const card = yield* pickCard(g, s, "Kartu mana yang dipasang?", bots(g, player(g, s.side).hand).filter((c) => uniqueAllows(g, s.side, c)), attachHint(g));
        if (!card || !s.unit) return;
        takeFromHand(g, card);
        attach(g, card, s.unit);
        const buster = player(g, s.side).units.some((u) => !u.faceDown && [u.card, ...u.attached].some((c) => nameHas(g, c, "Buster")));
        if (buster) {
          const spare = yield* pickCard(g, s, "Buang kartu mana dari tangan?", player(g, s.side).hand, (c) => -def(g, c).power / 1000, "discard");
          if (spare) discardFromHand(g, spare);
        }
      },
    }],
  }],
  ["BP02-076", {
    actions: [{
      zone: "HAND",
      label: "tukar kartu ini dari tangan dengan Doombot atau Buster lain di FIELD lu",
      can: (g, s) => swapSpots(g, s).length > 0,
      hint: (g, s) => (swapSpots(g, s).some(({ unit, card }) => unit.place !== "BASE" && unit.card === card) ? 28 : -3),
      *run(g, s) {
        const spots = swapSpots(g, s);
        const options = spots.map(({ unit, card }) => ({
          id: `c${card.uid}`,
          label: unit.card === card ? `${short(g, card)} di ${placeLabel[unit.place]}` : `${short(g, card)} yang terpasang di ${short(g, unit.card)}`,
          hint: (unit.place === "BASE" ? -9 : 0) - (unit.card === card ? 0 : 4) - def(g, card).power / 1000,
          uids: [card.uid],
        }));
        const id = yield* ask(g, s.side, "target", "Tukar dengan siapa?", options, { source: s.card.no });
        const spot = spots.find(({ card }) => `c${card.uid}` === id);
        if (spot) swapFromHand(g, s.side, s.card, spot.unit, spot.card);
      },
    }],
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Buang 1 kartu teratas deck buat masukin 1 karakter lawan Lv3 ke bawah ke RETREAT?",
      hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).some((u) => level(g, u) <= 3)),
      when: (_g, s, ev) => entered(s, ev),
      ...mill,
      *run(g, s) {
        millTop(g, s.side, 1);
        yield* sendToRetreat(g, s, foes(g, s).filter((u) => level(g, u) <= 3));
      },
    }],
  }],
  ["BP02-077", {
    triggers: [
      {
        zone: "FIELD",
        on: "enter",
        optional: "Taruh sampai 3 Doombot atau Buster dari RETREAT ke BATTLE?",
        hint: () => 2,
        when: (g, s, ev) => entered(s, ev) && g.state.active !== s.side,
        can: (g, s) => freeSlots(g, s.side).length > 0 && bots(g, player(g, s.side).retreat).some((c) => uniqueAllows(g, s.side, c)),
        *run(g, s) {
          for (let i = 0; i < 3; i++) {
            const pool = bots(g, player(g, s.side).retreat).filter((c) => uniqueAllows(g, s.side, c));
            if (pool.length === 0 || freeSlots(g, s.side).length === 0) return;
            const card = yield* pickCard(g, s, `Doombot ke-${i + 1} yang ditaruh ke BATTLE?`, pool, (c) => def(g, c).power, "target", "Cukup segini");
            if (!card) return;
            yield* bringToField(g, s.side, card, true, takeFromRetreat);
          }
        },
      },
      {
        zone: "FIELD",
        on: "turnEnd",
        when: () => true,
        *run(g, s) {
          const gone = battle(g, s.side).filter((u) => !nameHas(g, u.card, "Doctor Doom"));
          if (gone.length === 0) return;
          gone.forEach((u) => pruneUnit(g, u, s.side));
          const back = player(g, s.side).void.filter((c) => nameHas(g, c, "Doombot"));
          player(g, s.side).void = player(g, s.side).void.filter((c) => !back.includes(c));
          player(g, s.side).deck.push(...back);
          if (back.length) say(g, s.side, "effect", `${back.length} Doombot balik dari VOID ke bawah deck`, { act: `${back.length} Doombot VOID → deck` });
        },
      },
    ],
  }],
  ["BP02-081", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "FIELD",
      label: "tunjukkan 1 kartu Doom dari tangan, taruh tertutup ke BASE",
      times: 1,
      can: (g, s) => player(g, s.side).hand.some((c) => nameHas(g, c, "Doom")),
      hint: (g, s) => (base(g, s.side).length < 4 ? 14 : -3),
      *run(g, s) {
        const card = yield* pickCard(g, s, "Kartu Doom mana yang ditaruh tertutup?", player(g, s.side).hand.filter((c) => nameHas(g, c, "Doom")), (c) => -attachHint(g)(c));
        if (!card) return;
        say(g, s.side, "effect", `${player(g, s.side).name} tunjukkan ${short(g, card)}`, { cards: [card.no], act: "ditunjukin" });
        if (base(g, s.side).length < BASE_LIMIT) {
          takeFromHand(g, card);
          setFaceDown(g, s.side, card, true);
        }
        emit(g, { type: "revealed", side: s.side });
      },
    }],
    triggers: [{
      zone: "FIELD",
      on: "revealed",
      once: true,
      when: (_g, s, ev) => ev.type === "revealed" && ev.side === s.side,
      can: (g, s) => player(g, s.side).hand.length < player(g, other(s.side)).hand.length,
      *run(g, s) {
        draw(g, s.side, 1);
      },
    }],
  }],
  ["BP02-082", {
    autos: [powerIf("FIELD", (_g, s) => {
      const host = attachedSelf(s);
      return host ? [{ target: host, stat: "power", op: "add", value: 2000 }] : [];
    })],
    triggers: [{
      zone: "BATTLE",
      on: "attack",
      once: true,
      optional: "Buang 1 kartu teratas deck buat mindahin target ke BACK lawan?",
      hint: () => -1,
      when: (g, s, ev) => ev.type === "attack" && s.attached && s.unit?.card.uid === ev.uid && at(g, other(s.side), ev.target) !== undefined,
      ...mill,
      *run(g, s, ev) {
        const target = ev.type === "attack" ? at(g, other(s.side), ev.target) : undefined;
        if (!target || millTop(g, s.side, 1) === 0) return;
        if (!at(g, other(s.side), "BACK") && targetable(g, s, target)) relocate(g, target, "BACK");
      },
    }],
  }],
  ["BP02-083", {
    shieldsHost: true,
    triggers: [{
      zone: "BATTLE",
      on: "won",
      once: true,
      optional: "Pindahkan 1 kartu dari RETREAT ke VOID biar karakter ini bisa nyerang sekali lagi?",
      hint: (g, s) => (g.state.active === s.side ? 2 : -1),
      when: (_g, s, ev) => ev.type === "won" && s.attached && s.unit?.card.uid === ev.uid,
      can: (g, s) => player(g, s.side).retreat.length > 0,
      *run(g, s) {
        yield* pruneAny(g, s);
        if (s.unit) s.unit.extraAttacks += 1;
        if (s.unit) say(g, s.side, "effect", `${unitName(g, s.unit)} bisa nyerang sekali lagi`, { cards: [s.unit.card.no], act: "bisa nyerang lagi" });
      },
    }],
  }],
  ["BP02-090", {
    autos: [powerIf("FIELD", (g, s) => {
      if (!s.unit || s.attached) return [];
      const count = doomCards(g, s.side);
      return [{ target: s.unit, stat: "range", op: "add", value: count }, { target: s.unit, stat: "power", op: "add", value: count * 1000 }];
    })],
    actions: [{
      zone: "FIELD",
      label: "pindahkan kartu ini ke BATTLE, lalu 1 kartu RETREAT masuk VOID",
      times: 1,
      can: (g, s) => freeSlots(g, s.side).length > 0 && (s.attached || s.unit?.place === "BASE"),
      hint: (g, s) => (s.attached ? (freeSlots(g, s.side).some((p) => p !== "BACK") ? 26 : 5) : 30),
      *run(g, s) {
        const place = yield* pickPlace(g, s.side, s.card, freeSlots(g, s.side));
        if (!s.unit) return;
        if (s.attached) {
          const host = s.unit;
          host.attached = host.attached.filter((c) => c.uid !== s.card.uid);
          player(g, s.side).units.push({ ...host, card: s.card, place, attached: [], attacks: 0, extraAttacks: 0, placedTurn: 0, movedTurn: g.state.turn, mods: [], autos: [] });
          say(g, s.side, "effect", `${short(g, s.card)} lepas dari ${unitName(g, host)} ke ${placeLabel[place]}`, { cards: [s.card.no], act: `lepas ke ${placeLabel[place]}` });
        } else {
          relocate(g, s.unit, place);
        }
        yield* pruneAny(g, s);
      },
    }],
  }],
  ["BP02-091", {
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      optional: "Taruh 3 Doombot atau Buster dari RETREAT tertutup ke BASE?",
      hint: () => 1,
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => base(g, s.side).length < BASE_LIMIT && bots(g, player(g, s.side).retreat).length > 0,
      miss: (g, s) => (base(g, s.side).length < BASE_LIMIT ? "nggak ada Doombot atau Buster di RETREAT" : "BASE lu penuh"),
      *run(g, s) {
        for (let i = 0; i < 3; i++) {
          if (base(g, s.side).length >= BASE_LIMIT) return;
          const card = yield* pickCard(g, s, `Doombot ke-${i + 1} yang ditaruh tertutup?`, bots(g, player(g, s.side).retreat), (c) => -attachHint(g)(c));
          if (!card) return;
          takeFromRetreat(g, card);
          setFaceDown(g, s.side, card);
        }
      },
    }],
  }],
  ["BP02-092", {
    actions: [{
      zone: "HAND",
      label: "buang kartu ini, lalu boleh ambil 1 kartu Doom lain dari RETREAT ke tangan",
      can: () => true,
      hint: (g, s) => (graveWith(g, s.side, (c) => nameHas(g, c, "Doom") && def(g, c).name !== def(g, s.card).name).length > 0 ? 16 : -6),
      *run(g, s) {
        discardFromHand(g, s.card);
        const card = yield* pickCard(g, s, "Kartu Doom mana yang diambil?", graveWith(g, s.side, (c) => nameHas(g, c, "Doom") && def(g, c).name !== def(g, s.card).name), attachHint(g), "target", "Nggak ambil");
        if (!card) return;
        takeFromRetreat(g, card);
        player(g, s.side).hand.push(card);
        say(g, s.side, "effect", `${short(g, card)} balik ke tangan`, { cards: [card.no], act: "→ tangan" });
      },
    }],
  }],
  ["BP02-093", {
    autos: [powerIf("BATTLE", (g, s) => {
      const value = battle(g, s.side).filter((u) => def(g, u.card).range === 0).length;
      return battle(g, s.side).filter((u) => nameHas(g, u.card, "Doom")).map((target) => ({ target, stat: "range", op: "set", value }));
    })],
  }],
]);

const swapSpots = (g: Game, s: Source): { unit: Unit; card: Card }[] =>
  player(g, s.side).units.flatMap((unit) =>
    (unit.faceDown ? [] : [unit.card, ...unit.attached])
      .filter((card) => card.owner === s.side && isBot(g, card) && def(g, card).name !== def(g, s.card).name)
      .map((card) => ({ unit, card })),
  );

export const RULINGS: readonly string[] = [
  "Kartu yang dipasang dari tangan dihitung masuk FIELD, jadi efek \"saat masuk FIELD\"-nya jalan (aturan 301.25.a).",
  "Efek kartu yang terpasang tetap aktif di area tempat karakternya berada. Buku aturan nggak nulis ini terang-terangan.",
  "Kartu yang terpasang ikut dihitung sebagai kartu di FIELD, termasuk buat UNIQUE dan hitungan nama Doom.",
  "Ebony Maw SD06-004: Power lawan -1000, atau -2000 kalau dipanggil ke FRONT. Ini ikut teks Indonesia, teks Inggrisnya berarti -3000.",
  "Falcon SD03-002 dan Leviathan SD06-012: kalau BASE lawan udah 6 kartu, karakter yang dipindah masuk RETREAT. Ini keputusan lu, buku aturan nggak nulis kasusnya.",
  "Loki BP01-063 bisa jalan dari penurunan Power oleh efek siapa pun, termasuk Iceman sendiri.",
  "UNIQUE dihitung dari nama lengkap termasuk judulnya, jadi dua Doctor Doom dengan judul beda boleh bareng.",
  "Prototype BP02-093 yang terpasang tetap ngubah R semua karakter Doom di BATTLE.",
  "ONSLAUGHT mengikuti teks di kartunya: serangan ke slot kosong dapat 2 Rush Point.",
];
