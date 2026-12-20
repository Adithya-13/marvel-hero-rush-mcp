import {
  addMod,
  ask,
  attachCard,
  attachUnit,
  banHighCost,
  base,
  battle,
  canAttach,
  cardToHand,
  cardToRetreat,
  coverUnit,
  def,
  discardFromHand,
  draw,
  emit,
  findUnit,
  flipUp,
  freeSlots,
  grant,
  handLevel,
  hasFlag,
  hideCard,
  level,
  millTop,
  pickCard,
  pickPlace,
  pickUnit,
  player,
  power,
  pruneFromHand,
  pruneFromRetreat,
  pruneUnit,
  randomOf,
  relocate,
  removeAttached,
  retreatUnit,
  short,
  sourceLv,
  swapHost,
  targetable,
  toDeck,
  traitHas,
  type Activated,
  type AutoMod,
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
  canMoveOnce,
  cardsOn,
  discardOne,
  entered,
  flagsIn,
  foeBase,
  foeField,
  foeSet,
  foes,
  grave,
  hittable,
  host,
  inHand,
  lostFight,
  lowHint,
  mine,
  modsIn,
  moveOnce,
  movedBase,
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
  retreatRandomSet,
  reveal,
  self,
  sendToBase,
  still,
  strongHint,
  threat,
  unitColor,
  unitName,
  unitTrait,
  voided,
  weaken,
  worthIt,
} from "../kit.js";
import { BASE_LIMIT, isBattle, other, placeLabel, type Card, type Game, type GameEvent, type Option, type Side, type Steps, type Unit } from "../model.js";

const withTrait = (g: Game, trait: string) => (c: Card): boolean => traitHas(g, c, trait);
const anyCard = (): boolean => true;
const drop = (g: Game, card: Card): void => discardFromHand(g, card);
const noEffects = (g: Game, card: Card): boolean => ["", "-", "[AUTO]"].includes(def(g, card).text.trim());
const selfGains = (s: Source, value: number): AutoMod[] => {
  const unit = own(s);
  return unit ? [{ target: unit, stat: "range", op: "add", value }, { target: unit, stat: "power", op: "add", value: value * 1000 }] : [];
};
const boost = (g: Game, s: Source, value: number): void => {
  const unit = still(g, own(s));
  if (!unit) return;
  addMod(g, unit, "range", value, s.side);
  addMod(g, unit, "power", value * 1000, s.side);
};
const millBottom = (g: Game, side: Side, count: number): number => {
  const cards = player(g, side).deck.slice(-count).reverse();
  cards.forEach((card) => cardToRetreat(g, card));
  return cards.length;
};
const enteredFoe = (g: Game, s: Source, ev: GameEvent): Unit | undefined =>
  ev.type === "enter" && !ev.attached && ev.side !== s.side ? findUnit(g, ev.uid) : undefined;
const struck = (g: Game): Unit | undefined => {
  const uid = g.state.attackLog.at(-1)?.target;
  return uid === null || uid === undefined ? undefined : findUnit(g, uid);
};
const struckBefore = (g: Game): boolean => {
  const uid = g.state.attackLog.at(-1)?.target;
  return g.state.attackLog.slice(0, -1).some((a) => a.target !== null && a.target === uid);
};
const present = (g: Game, s: Source): boolean => {
  const unit = still(g, s.unit);
  if (!unit) return false;
  return s.attached ? unit.attached.some((c) => c.uid === s.card.uid) : unit.card.uid === s.card.uid;
};
const pruneSelf = (g: Game, s: Source): void => {
  if (!s.unit) return;
  if (s.attached) removeAttached(g, s.unit, s.card, "VOID", s.side);
  else pruneUnit(g, s.unit, s.side);
};
const coverSelf = (g: Game, s: Source): void => {
  const unit = still(g, own(s));
  if (unit) coverUnit(g, unit);
};
const fullNote = (g: Game, side: Side, prompt: string): string => (base(g, side).length >= BASE_LIMIT ? `${prompt} BASE-nya penuh, jadi masuk RETREAT.` : prompt);
const hosts = (g: Game, s: Source, units: Unit[]): Unit[] => hittable(g, s, units).filter((u) => canAttach(g, s.card, u));
const allUnits = (g: Game): Unit[] => g.state.players.flatMap((p) => p.units).filter((u) => !u.faceDown);
function* attachSelf(g: Game, s: Source, units: Unit[], hint: (u: Unit) => number): Steps<Unit | null> {
  const to = yield* pickUnit(g, s, `Pasang ${short(g, s.card)} ke siapa?`, hosts(g, s, units), hint);
  if (to) attachCard(g, s.card, to);
  return to;
}

const youAttached = (s: Source, ev: GameEvent): boolean => ev.type === "attached" && ev.card.uid === s.card.uid && (ev.by === s.side || ev.by === s.card.owner);
const attacher = (s: Source, ev: GameEvent): Source => (ev.type === "attached" ? { ...s, side: ev.by } : s);
const millWhenAttached = (count: number): Trigger => ({
  zone: "FIELD",
  on: "attached",
  when: (_g, s, ev) => youAttached(s, ev),
  *run(g, s, ev) {
    millTop(g, attacher(s, ev).side, count);
  },
});

const enterFromHand = (label: string, ready: (g: Game, s: Source) => boolean): Activated => ({
  zone: "HAND",
  label,
  can: (g, s) => ready(g, s) && canBring(g, s.side, s.card, "FIELD"),
  hint: () => 30,
  *run(g, s) {
    yield* bring(g, s.side, s.card, "FIELD");
  },
});

const webGrave = (g: Game, side: Side): Card[] => grave(g, side, withTrait(g, "Web"));
const machineOnField = (g: Game, except?: Card): boolean =>
  ([0, 1] as const).some((side) => cardsOn(g, side).some((c) => c.uid !== except?.uid && traitHas(g, c, "Machine")));
const movableArch = (g: Game, s: Source): Unit[] =>
  hittable(g, s, myBattle(g, s)).filter((u) => (unitTrait(g, u, "Web") || unitName(g, u, "Archenemy")) && !hasFlag(u, "noMove") && canMoveOnce(g, u));
const smaller = (g: Game): Side | null => {
  const [a, b] = [battle(g, 0).length, battle(g, 1).length];
  return a === b ? null : a < b ? 0 : 1;
};
const coverable = (g: Game, s: Source): Unit[] => hittable(g, s, [...myBase(g, s), ...foeBase(g, s)]).filter((u) => def(g, u.card).level <= 3);
const phageTargets = (g: Game, s: Source): Card[] =>
  grave(g, other(s.side), (c) => def(g, c).level === 3 && traitHas(g, c, "Human") && canBring(g, s.side, c, "BATTLE"));
const riotPrey = (g: Game, s: Source, ev: GameEvent): Unit | undefined => {
  const unit = ev.type === "attack" && ev.side !== s.side ? still(g, ev.unit) : undefined;
  return unit && unitTrait(g, unit, "Human") && def(g, unit.card).power <= 3000 ? unit : undefined;
};
const humanCards = (g: Game, s: Source): { unit: Unit; card: Card }[] =>
  hittable(g, s, myBattle(g, s)).flatMap((unit) => [unit.card, ...unit.attached].filter(withTrait(g, "Human")).map((card) => ({ unit, card })));

export const SP01B: ReadonlyMap<string, Script> = new Map<string, Script>([
  ["EB01-006", {
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      when: (g, s, ev) => {
        const foe = enteredFoe(g, s, ev);
        return own(s) !== null && foe !== undefined && level(g, foe) === 6;
      },
      *run(g, s, ev) {
        const both = [still(g, own(s)), enteredFoe(g, s, ev)].filter((u) => u !== undefined);
        hittable(g, s, both).forEach((u) => addMod(g, u, "power", -1000, s.side));
      },
    }],
  }],
  ["EB01-007", {
    actions: [{
      zone: "BATTLE",
      label: "masukin 1 Avengers Lv3 lu ke RETREAT, lalu boleh taruh 1 Avengers Lv3 dari tangan ke BATTLE",
      times: 1,
      can: (g, s) => hittable(g, s, mine(g, s)).some((u) => level(g, u) === 3 && unitTrait(g, u, "Avengers")),
      hint: () => -2,
      *run(g, s) {
        const paid = yield* pickUnit(g, s, "Avengers Lv3 mana yang masuk RETREAT?", mine(g, s).filter((u) => level(g, u) === 3 && unitTrait(g, u, "Avengers")), ownLoss(g));
        if (!paid) return;
        retreatUnit(g, paid, "effect", s.side);
        yield* bringOne(g, s, "Avengers Lv3 mana yang ditaruh ke BATTLE?", inHand(g, s.side, (c) => handLevel(g, c) === 3 && traitHas(g, c, "Avengers")), "BATTLE", "Nggak usah");
      },
    }],
  }],
  ["EB01-008", {
    triggers: [{
      zone: "FIELD",
      on: "moved",
      once: true,
      when: (_g, s, ev) => movedBase(s, ev),
      *run(g, s) {
        const unit = still(g, own(s));
        if (unit) addMod(g, unit, "power", voided(g, s.side).length * 1000, s.side);
      },
    }],
  }],
  ["EB01-009", {
    triggers: [{
      zone: "BATTLE",
      on: "won",
      optional: "Masukin kartu ini dan 1 karakter lawan Lv3 ke bawah ke RETREAT?",
      hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).some((u) => level(g, u) <= 3 && s.unit !== null && threat(g)(u) > threat(g)(s.unit))),
      when: (_g, s, ev) => self(s, ev),
      can: (g, s) => present(g, s) && hittable(g, s, foes(g, s)).some((u) => level(g, u) <= 3),
      *run(g, s) {
        const foe = yield* pickUnit(g, s, "Siapa yang ikut masuk RETREAT?", foes(g, s).filter((u) => level(g, u) <= 3), threat(g));
        const unit = still(g, own(s));
        if (unit) retreatUnit(g, unit, "effect", s.side);
        if (foe) retreatUnit(g, foe, "effect", s.side);
      },
    }],
  }],
  ["EB01-011", { keywords: ["COUNTER"] }],
  ["EB01-014", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "FIELD",
      on: "attached",
      when: (_g, s, ev) => youAttached(s, ev),
      *run(g, s, ev) {
        const you = attacher(s, ev);
        const card = yield* pickCard(g, you, "Karakter Web mana yang balik ke tangan?", [...webGrave(g, you.side), ...voided(g, you.side, withTrait(g, "Web"))], strongHint(g));
        if (card) cardToHand(g, card);
      },
    }],
    actions: [{
      zone: "HAND",
      label: "pindahin 5 karakter Web dari RETREAT ke VOID, taruh kartu ini ke BATTLE dan 1 karakter lawan masuk RETREAT",
      can: (g, s) => freeSlots(g, s.side).length > 0 && webGrave(g, s.side).length >= 5,
      hint: (g, s) => (canBring(g, s.side, s.card, "BATTLE") ? 30 : -5),
      *run(g, s) {
        for (let i = 0; i < 5; i++) yield* pruneGrave(g, s, webGrave(g, s.side));
        yield* bring(g, s.side, s.card, "BATTLE");
        yield* retreatOne(g, s, foeField(g, s));
      },
    }],
  }],
  ["PB01-001", {
    triggers: [{
      zone: "BATTLE",
      on: "won",
      when: (_g, s, ev) => self(s, ev),
      *run(g, s) {
        hittable(g, s, myBattle(g, s)).filter((u) => u !== s.unit && unitTrait(g, u, "GOTG")).forEach((u) => addMod(g, u, "range", 1, s.side));
      },
    }],
  }],
  ["PB01-002", {
    triggers: [{
      zone: "BATTLE",
      on: "attack",
      when: (g, s, ev) => attacks(s, ev) && struckBefore(g),
      can: (g) => struck(g) !== undefined,
      *run(g, s) {
        const target = struck(g);
        if (target && targetable(g, s, target)) retreatUnit(g, target, "effect", s.side);
      },
    }],
  }],
  ["PB01-003", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "BASE",
      on: "enter",
      optional: "Pindahin Star-Lord ini ke VOID buat balikin karakter lawan itu ke bawah deck-nya?",
      hint: (g, s, ev) => {
        const foe = enteredFoe(g, s, ev);
        return worthIt(foe !== undefined && power(g, foe) >= 2500);
      },
      when: (g, s, ev) => enteredFoe(g, s, ev) !== undefined && ev.type === "enter" && !ev.byCall,
      can: (g, s, ev) => {
        const foe = enteredFoe(g, s, ev);
        return present(g, s) && foe !== undefined && targetable(g, s, foe);
      },
      miss: () => "karakternya udah nggak bisa kena",
      *run(g, s, ev) {
        pruneSelf(g, s);
        const foe = enteredFoe(g, s, ev);
        if (foe) toDeck(g, foe, "bottom", s.side);
      },
    }],
  }],
  ["PB01-004", {
    autos: [modsIn("BATTLE", (g, s) => selfGains(s, myBattle(g, s).filter((u) => u !== s.unit && unitTrait(g, u, "GOTG")).length))],
  }],
  ["PB01-005", {
    actions: [enterFromHand("taruh kartu ini dari tangan ke FIELD", (g, s) => myBattle(g, s).filter((u) => unitTrait(g, u, "GOTG")).length >= 2)],
  }],
  ["PB01-006", {
    autos: [modsIn("BATTLE", (g, s) => {
      const unit = own(s);
      return unit ? [{ target: unit, stat: "power", op: "add", value: inHand(g, s.side).length * -1000 }] : [];
    })],
  }],
  ["PB01-007", {
    triggers: [{
      zone: "BATTLE",
      on: "attack",
      when: (_g, s, ev) => attacks(s, ev),
      can: (g, s) => {
        const target = struck(g);
        return target !== undefined && s.unit !== null && power(g, target) > power(g, s.unit);
      },
      *run(g, s) {
        const target = struck(g);
        if (target && targetable(g, s, target)) addMod(g, target, "power", -2000, s.side);
      },
    }],
  }],
  ["PB01-008", {
    hand: [{
      zone: "HAND",
      keywords: (g, s, card) => (card.uid === s.card.uid && myBattle(g, s).length > 0 && myBattle(g, s).every((u) => unitColor(g, u, "yellow")) ? ["COUNTER"] : []),
    }],
  }],
  ["PB01-009", {
    actions: [{
      zone: "HAND",
      label: "masukin 6 kartu BASE lu ke RETREAT, lalu taruh kartu ini dari tangan ke FIELD",
      can: (g, s) => hittable(g, s, base(g, s.side)).length >= 6,
      hint: () => 8,
      *run(g, s) {
        hittable(g, s, base(g, s.side)).slice(0, 6).forEach((u) => retreatUnit(g, u, "effect", s.side));
        yield* bring(g, s.side, s.card, "FIELD");
      },
    }],
  }],
  ["PB01-010", {
    actions: [{
      zone: "HAND",
      label: "taruh kartu ini dari tangan ke BATTLE lawan",
      can: (g, s) => mySet(g, s).length > foeSet(g, s).length && canBring(g, other(s.side), s.card, "BATTLE"),
      hint: (g, s) => (foes(g, s).some((u) => power(g, u) <= 4500) ? 6 : -4),
      *run(g, s) {
        yield* bring(g, other(s.side), s.card, "BATTLE", s.side);
      },
    }],
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      when: (_g, s, ev) => entered(s, ev),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Karakter lu yang mana yang masuk RETREAT?", myBattle(g, s).filter((u) => power(g, u) <= 4500), ownLoss(g));
        if (unit) retreatUnit(g, unit, "effect", s.side);
      },
    }],
  }],
  ["PB01-011", {
    actions: [{
      zone: "VOID",
      label: "pindahin 1 karakter Lv4 ke atas dari RETREAT ke VOID, lalu taruh kartu ini dari VOID ke FIELD",
      times: 1,
      can: (g, s) => grave(g, s.side, (c) => def(g, c).level >= 4).length > 0,
      hint: (g, s) => (canBring(g, s.side, s.card, "FIELD") ? 28 : -5),
      *run(g, s) {
        const paid = yield* pruneGrave(g, s, grave(g, s.side, (c) => def(g, c).level >= 4));
        if (paid) yield* bring(g, s.side, s.card, "FIELD");
      },
    }],
  }],
  ["SP01-041", {
    autos: [modsIn("BATTLE", (g, s) => {
      const count = own(s)?.attached.length ?? 0;
      return onFront(foes(g, s)).map((target) => ({ target, stat: "range", op: "add", value: -count }));
    })],
    triggers: [{
      zone: "BATTLE",
      on: "won",
      when: (_g, s, ev) => self(s, ev),
      can: (g, s) => hittable(g, s, foes(g, s)).some((u) => power(g, u) <= 4000),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, fullNote(g, other(s.side), "Siapa yang dipindah ke BASE?"), foes(g, s).filter((u) => power(g, u) <= 4000), threat(g));
        if (unit && sendToBase(g, unit, s.side) === "BASE" && machineOnField(g)) pruneUnit(g, unit, s.side);
      },
    }],
  }],
  ["SP01-044", {
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      optional: "Balik 1 karakter Lv asli 3 ke bawah di BASE jadi tertutup biar kartu ini dapat R+3 dan Power +3000?",
      hint: () => 2,
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => coverable(g, s).length > 0,
      miss: () => "nggak ada karakter Lv3 ke bawah di BASE",
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Siapa yang dibalik jadi tertutup?", coverable(g, s), (u) => (u.side === s.side ? -1 : 1) * threat(g)(u));
        if (!unit) return;
        coverUnit(g, unit);
        boost(g, s, 3);
      },
    }],
  }],
  ["SP01-045", {
    autos: [modsIn("BATTLE", (g, s) => {
      const value = myBattle(g, s).filter((u) => def(g, u.card).power === 500).length;
      return myBattle(g, s).map((target) => ({ target, stat: "range", op: "set", value }));
    })],
  }],
  ["SP01-046", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => hittable(g, s, foeBase(g, s)).some((u) => level(g, u) <= mySet(g, s).length),
      miss: () => "nggak ada karakter di BASE lawan yang Lv-nya cukup rendah",
      *run(g, s) {
        const count = mySet(g, s).length;
        const unit = yield* pruneOne(g, s, foeBase(g, s).filter((u) => level(g, u) <= count));
        if (unit) boost(g, s, count);
      },
    }],
  }],
  ["SP01-047", {
    keywords: ["UNIQUE"],
    autos: [modsIn("FIELD", (_g, s) => selfGains(s, own(s)?.attached.length ?? 0))],
    actions: [
      {
        zone: "HAND",
        label: "taruh kartu ini ke BATTLE, lalu pasang Symbiote beda nama dari RETREAT",
        can: (g, s) => grave(g, s.side, withTrait(g, "Symbiote")).length >= 4 && canBring(g, s.side, s.card, "BATTLE"),
        hint: () => 40,
        *run(g, s) {
          const unit = yield* bring(g, s.side, s.card, "BATTLE");
          if (!unit) return;
          const used = new Set<string>();
          for (;;) {
            const pool = grave(g, s.side, (c) => traitHas(g, c, "Symbiote") && !used.has(def(g, c).name) && canAttach(g, c, unit));
            const card = yield* pickCard(g, s, "Symbiote mana yang dipasang ke Knull?", pool, strongHint(g), "target", "Cukup segini");
            if (!card) return;
            used.add(def(g, card).name);
            attachCard(g, card, unit);
          }
        },
      },
      {
        zone: "BATTLE",
        label: "dapat efek 1 kartu yang terpasang giliran ini",
        times: 1,
        counter: true,
        can: (_g, s) => (own(s)?.attached.length ?? 0) > 0,
        hint: () => 2,
        *run(g, s) {
          const unit = own(s);
          if (!unit) return;
          const card = yield* pickCard(g, s, "Efek kartu mana yang dipakai?", unit.attached, (c) => (noEffects(g, c) ? -1 : 1));
          if (card) grant(g, unit, `as:${card.no}`, s.side);
        },
      },
    ],
  }],
  ["SP01-048", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "BASE",
      label: "masukin 1 karakter Human lu ke RETREAT, lalu ambil 1 kartu",
      times: 1,
      counter: true,
      can: (g, s) => hittable(g, s, mine(g, s)).some((u) => unitTrait(g, u, "Human")),
      hint: () => -2,
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Karakter Human mana yang masuk RETREAT?", mine(g, s).filter((u) => unitTrait(g, u, "Human")), ownLoss(g));
        if (!unit) return;
        retreatUnit(g, unit, "effect", s.side);
        draw(g, s.side, 1);
      },
    }],
  }],
  ["SP01-049", {
    actions: [{
      zone: "BATTLE",
      label: "yang karakter BATTLE-nya lebih sedikit ambil 1 kartu, lalu buang 1 kartu terbawah deck-nya",
      times: 1,
      can: (g) => smaller(g) !== null,
      hint: (g, s) => (smaller(g) === s.side && player(g, s.side).deck.length > 8 ? 12 : -5),
      *run(g) {
        const side = smaller(g);
        if (side === null) return;
        draw(g, side, 1);
        millBottom(g, side, 1);
      },
    }],
  }],
  ["SP01-050", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Taruh 1 karakter Human Lv3 dari RETREAT lawan ke BATTLE lu, lalu pasang Phage ke dia?",
      hint: () => 1,
      when: (_g, s, ev) => called(s, ev),
      can: (g, s) => phageTargets(g, s).length > 0,
      miss: () => "nggak ada Human Lv3 di RETREAT lawan, atau BATTLE lu penuh",
      *run(g, s) {
        const card = yield* pickCard(g, s, "Karakter lawan mana yang lu ambil?", phageTargets(g, s), strongHint(g));
        const unit = card ? yield* bring(g, s.side, card, "BATTLE", s.side) : null;
        const phage = still(g, own(s));
        if (unit && phage) attachUnit(g, phage, unit);
      },
    }],
    immune: [{ zone: "FIELD", blocks: (g, s, unit, from) => host(s) === unit && sourceLv(g, from) === 1 }],
  }],
  ["SP01-051", {
    autos: [
      flagsIn("BATTLE", (g, s) => {
        const unit = own(s);
        return unit && foeField(g, s).some((u) => level(g, u) === 1) ? [{ target: unit, flag: "+DOUBLE ATTACK" }] : [];
      }),
      flagsIn("BATTLE", (g, s) => {
        const unit = own(s);
        return unit && foes(g, s).some((u) => level(g, u) === 6) ? [{ target: unit, flag: "+ASSAULT" }] : [];
      }),
    ],
  }],
  ["SP01-052", {
    keywords: ["AIR STRIKE"],
    cuts: [{ zone: "BATTLE", change: (_g, s, unit, amount) => (own(s) === unit ? amount * 2 : amount) }],
  }],
  ["SP01-053", {
    keywords: ["BLOCK"],
    autos: [modsIn("FIELD", (g, s) => {
      const unit = host(s);
      return unit && unitTrait(g, unit, "Human") ? [{ target: unit, stat: "power", op: "add", value: def(g, unit.card).range * -1000 }] : [];
    })],
    triggers: [{
      zone: "HAND",
      on: "attack",
      optional: "Buang 3 kartu terbawah deck buat masang Riot ke penyerang?",
      hint: (g, s, ev) => {
        const unit = riotPrey(g, s, ev);
        return worthIt(unit !== undefined && def(g, unit.card).range > 0 && player(g, s.side).deck.length > 8);
      },
      when: (g, s, ev) => riotPrey(g, s, ev) !== undefined,
      can: (g, s, ev) => {
        const unit = riotPrey(g, s, ev);
        return unit !== undefined && hosts(g, s, [unit]).length > 0 && player(g, s.side).deck.length > 3;
      },
      *run(g, s, ev) {
        millBottom(g, s.side, 3);
        const unit = riotPrey(g, s, ev);
        if (unit) attachCard(g, s.card, unit);
      },
    }],
  }],
  ["SP01-054", {
    triggers: [{
      zone: "BATTLE",
      on: "moved",
      when: (_g, s, ev) => ev.type === "moved" && ev.kind === "battleBase" && ev.side !== s.side,
      *run(g, s, ev) {
        const unit = ev.type === "moved" ? findUnit(g, ev.uid) : undefined;
        if (!unit || unit.faceDown || !targetable(g, s, unit)) return;
        addMod(g, unit, "power", -1000, s.side);
        if (power(g, unit) > 0) return;
        retreatUnit(g, unit, "effect", s.side);
        pruneFromRetreat(g, unit.card, s.side);
      },
    }],
  }],
  ["SP01-055", {
    triggers: [{
      zone: "FIELD",
      on: "moved",
      once: true,
      optional: "Buang 3 kartu dari tangan buat masang 1 Machine dari RETREAT ke kartu ini?",
      hint: () => -1,
      when: (_g, s, ev) => movedBase(s, ev),
      can: (g, s) => inHand(g, s.side).length >= 3,
      *run(g, s) {
        for (let i = 0; i < 3; i++) yield* discardOne(g, s, anyCard, drop);
        const unit = still(g, own(s));
        if (!unit) return;
        const card = yield* pickCard(g, s, "Machine mana yang dipasang?", grave(g, s.side, (c) => traitHas(g, c, "Machine") && canAttach(g, c, unit)), strongHint(g));
        if (card) attachCard(g, card, unit);
      },
    }],
  }],
  ["SP01-056", {
    triggers: [{
      zone: "FIELD",
      on: "moved",
      once: true,
      when: (_g, s, ev) => movedBase(s, ev),
      can: (g, s) => foeSet(g, s).length > 0,
      *run(g, s) {
        retreatRandomSet(g, s, 1);
      },
    }],
  }],
  ["SP01-057", {
    triggers: [{
      zone: "HAND",
      on: "enter",
      optional: "Buang kartu ini dari tangan buat masukin karakter Human Lv2 lawan itu ke RETREAT?",
      hint: () => 1,
      when: (g, s, ev) => {
        const foe = enteredFoe(g, s, ev);
        return foe !== undefined && level(g, foe) === 2 && unitTrait(g, foe, "Human") && targetable(g, s, foe);
      },
      can: (g, s, ev) => {
        const foe = enteredFoe(g, s, ev);
        return foe !== undefined && targetable(g, s, foe);
      },
      *run(g, s, ev) {
        discardFromHand(g, s.card);
        const foe = enteredFoe(g, s, ev);
        if (foe) retreatUnit(g, foe, "effect", s.side);
      },
    }],
  }],
  ["SP01-058", {
    actions: [{
      zone: "FRONT",
      label: "buang kartu terbawah kedua deck sebanyak karakter WING lawan, R kartu ini naik segitu",
      times: 1,
      can: (g, s) => own(s) !== null && onWing(foes(g, s)).length > 0,
      hint: (g, s) => (player(g, s.side).deck.length > 8 ? 14 : -5),
      *run(g, s) {
        const count = onWing(foes(g, s)).length;
        millBottom(g, s.side, count);
        millBottom(g, other(s.side), count);
        const unit = still(g, own(s));
        if (unit) addMod(g, unit, "range", count, s.side);
      },
    }],
  }],
  ["SP01-059", {
    actions: [{
      zone: "HAND",
      label: "pasang kartu ini ke 1 karakter Human di FIELD, Power-nya +1000",
      can: (g, s) => hosts(g, s, allUnits(g)).some((u) => unitTrait(g, u, "Human")),
      hint: () => -2,
      *run(g, s) {
        const unit = yield* attachSelf(g, s, allUnits(g).filter((u) => unitTrait(g, u, "Human")), (u) => (u.side === s.side ? 1 : -1) * (isBattle(u.place) ? 3 : -1));
        if (unit) addMod(g, unit, "power", 1000, s.side);
      },
    }],
    triggers: [{
      zone: "BATTLE",
      on: "turnEnd",
      when: (g, s, ev) => {
        const unit = host(s);
        return ev.type === "turnEnd" && ev.side === s.side && unit !== null && !g.state.attackLog.some((a) => a.attacker === unit.card.uid);
      },
      can: (g, s) => present(g, s),
      *run(g, s) {
        const unit = still(g, host(s));
        if (unit && targetable(g, s, unit)) pruneUnit(g, unit, s.side);
      },
    }],
  }],
  ["SP01-060", {
    triggers: [{
      zone: "FIELD",
      on: "moved",
      once: true,
      when: (_g, s, ev) => movedBase(s, ev),
      can: (g, s) => mySet(g, s).length > 0,
      *run(g, s) {
        const sameLevel = (c: Card): Card[] => grave(g, s.side, (x) => def(g, x).level === def(g, c).level);
        const shown = yield* pickCard(g, s, "Kartu tertutup mana yang ditunjukin?", mySet(g, s).map((u) => u.card), (c) => (sameLevel(c).length > 0 ? 2 : 0));
        if (!shown) return;
        reveal(g, s, [shown], "BASE");
        emit(g, { type: "revealed", side: s.side, card: shown, from: "BASE" });
        if (base(g, s.side).length >= BASE_LIMIT) return;
        const card = yield* pickCard(g, s, `Karakter Lv${def(g, shown).level} mana yang ditaruh tertutup di BASE?`, sameLevel(shown), lowHint(g));
        if (card) hideCard(g, s.side, card);
      },
    }],
  }],
  ["SP01-061", {
    actions: [{
      zone: "HAND",
      label: "taruh kartu ini ke WING, lalu balik semua kartu di BASE lu",
      can: (g, s) => g.state.active === s.side && g.state.callsBy[s.side] === 0 && mySet(g, s).length === myBase(g, s).length && canBring(g, s.side, s.card, "WING"),
      hint: (g, s) => (mySet(g, s).length >= 2 ? 10 : -2),
      *run(g, s) {
        if (!(yield* bring(g, s.side, s.card, "WING"))) return;
        const [down, up] = [mySet(g, s), myBase(g, s)];
        up.forEach((u) => coverUnit(g, u));
        down.forEach((u) => flipUp(g, u));
      },
    }],
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      when: (_g, s, ev) => entered(s, ev),
      *run(g, s) {
        banHighCost(g, s.side);
      },
    }],
  }],
  ["SP01-062", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "BASE",
      label: "pindahin 1 Human dari tangan ke VOID, ambil 1 kartu, lalu boleh taruh 1 karakter tanpa efek yang Lv-nya sama ke BATTLE",
      times: 1,
      can: (g, s) => inHand(g, s.side, withTrait(g, "Human")).length > 0,
      hint: () => 5,
      *run(g, s) {
        const gone = yield* discardOne(g, s, withTrait(g, "Human"), pruneFromHand);
        if (!gone) return;
        draw(g, s.side, 1);
        const twins = inHand(g, s.side, (c) => handLevel(g, c) === def(g, gone).level && noEffects(g, c));
        yield* bringOne(g, s, "Karakter tanpa efek mana yang ditaruh ke BATTLE?", twins, "BATTLE", "Nggak usah");
      },
    }],
  }],
  ["SP01-063", {
    keywords: ["UNIQUE"],
    triggers: [
      {
        zone: "HAND",
        on: "enter",
        optional: "Karakter Web lu masuk FIELD. Taruh Black Cat dari tangan ke FIELD?",
        hint: () => 2,
        when: (g, s, ev) => {
          const unit = ev.type === "enter" && !ev.attached && ev.side === s.side ? findUnit(g, ev.uid) : undefined;
          return unit !== undefined && unitTrait(g, unit, "Web") && canBring(g, s.side, s.card, "FIELD");
        },
        can: (g, s) => canBring(g, s.side, s.card, "FIELD"),
        *run(g, s) {
          yield* bring(g, s.side, s.card, "FIELD");
        },
      },
      {
        zone: "FIELD",
        on: "enter",
        when: (_g, s, ev) => entered(s, ev),
        can: (g, s) => inHand(g, other(s.side)).length > 0,
        miss: () => "tangan lawan kosong",
        *run(g, s) {
          const foe = other(s.side);
          randomOf(g, inHand(g, foe), 1).forEach((card) => hideCard(g, foe, card) || discardFromHand(g, card));
        },
      },
    ],
  }],
  ["SP01-064", {
    actions: [{
      zone: "FIELD",
      label: "tukar kartu ini dengan karakter Web yang dia pasangi, lalu dapat AIR STRIKE",
      times: 1,
      can: (g, s) => {
        const unit = host(s);
        return unit !== null && unitTrait(g, unit, "Web") && !hasFlag(unit, "noMove") && targetable(g, s, unit);
      },
      hint: () => -1,
      *run(g, s) {
        const unit = host(s);
        if (unit && swapHost(g, unit, s.card)) grant(g, unit, "+AIR STRIKE", s.side);
      },
    }],
    triggers: [{
      zone: "FIELD",
      on: "turnStart",
      once: true,
      when: (_g, s, ev) => ev.type === "turnStart" && ev.side !== s.side,
      can: (g, s) => present(g, s) && (own(s)?.attached ?? []).some(withTrait(g, "Web")),
      *run(g, s) {
        const unit = own(s);
        if (!unit) return;
        const card = yield* pickCard(g, s, "Kartu Web mana yang naik gantiin kartu ini?", unit.attached.filter(withTrait(g, "Web")), strongHint(g));
        if (card && swapHost(g, unit, card)) grant(g, unit, "+BLOCK", s.side);
      },
    }],
  }],
  ["SP01-066", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "BATTLE",
      label: "buang 1 kartu dari tangan, lalu taruh 1 Multiverse dari VOID ke BATTLE",
      times: 1,
      can: (g, s) => inHand(g, s.side).length > 0,
      hint: (g, s) => (voided(g, s.side, withTrait(g, "Multiverse")).some((c) => canBring(g, s.side, c, "BATTLE")) ? 25 : -5),
      *run(g, s) {
        const paid = yield* discardOne(g, s, anyCard, drop);
        if (!paid) return;
        const unit = yield* bringOne(g, s, "Multiverse mana yang ditaruh ke BATTLE?", voided(g, s.side, withTrait(g, "Multiverse")), "BATTLE");
        if (unit && level(g, unit) >= 4) yield* discardOne(g, s, anyCard, drop);
      },
    }],
  }],
  ["SP01-067", {
    autos: [flagsIn("FIELD", (_g, s) => {
      const unit = host(s);
      return unit ? [{ target: unit, flag: "silent" }] : [];
    })],
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      optional: "Pasang Anti-Venom ke 1 karakter di FIELD biar karakter itu kehilangan efeknya?",
      hint: () => -1,
      when: (_g, s, ev) => called(s, ev),
      can: (g, s) => present(g, s) && hosts(g, s, allUnits(g)).length > 0,
      miss: () => "nggak ada karakter lain di FIELD",
      *run(g, s) {
        const to = yield* pickUnit(g, s, "Pasang Anti-Venom ke siapa?", hosts(g, s, allUnits(g)), (u) => (u.side === s.side ? -5 : threat(g)(u)));
        const unit = still(g, own(s));
        if (to && unit) attachUnit(g, unit, to);
      },
    }],
  }],
  ["SP01-068", {
    triggers: [
      {
        zone: "RETREAT",
        on: "retreated",
        when: (_g, s, ev) => lostFight(s, ev) && ev.type === "retreated" && isBattle(ev.from),
        can: (g, s) => hosts(g, s, foes(g, s)).length > 0,
        *run(g, s) {
          yield* attachSelf(g, s, foes(g, s), (u) => (power(g, u) <= 4000 ? 5 : 0) + threat(g)(u));
        },
      },
      {
        zone: "BATTLE",
        on: "attached",
        when: (_g, s, ev) => youAttached(s, ev),
        can: (g, s) => present(g, s) && s.unit !== null && power(g, s.unit) <= 4000,
        *run(g, s, ev) {
          const you = attacher(s, ev);
          const unit = still(g, host(s));
          if (!unit || !targetable(g, you, unit)) return;
          const moved = unit.side === you.side ? yield* moveOnce(g, you, unit) : sendToBase(g, unit, you.side) === "BASE";
          if (moved && machineOnField(g, s.card)) coverUnit(g, unit);
        },
      },
    ],
  }],
  ["SP01-069", {
    actions: [{
      zone: "BASE",
      label: "1 karakter Web lu dapat R+1 dan Power +500, lalu kartu ini jadi tertutup",
      times: 1,
      counter: true,
      can: (g, s) => hittable(g, s, mine(g, s)).some((u) => unitTrait(g, u, "Web")),
      hint: (g, s) => (myBattle(g, s).some((u) => unitTrait(g, u, "Web")) ? 2 : -2),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Siapa yang dapat R+1 dan Power +500?", mine(g, s).filter((u) => unitTrait(g, u, "Web")), (u) => (isBattle(u.place) ? 3 : 0) + power(g, u) / 2000);
        if (!unit) return;
        addMod(g, unit, "range", 1, s.side);
        addMod(g, unit, "power", 500, s.side);
        coverSelf(g, s);
      },
    }],
  }],
  ["SP01-070", {
    triggers: [
      millWhenAttached(3),
      {
        zone: "FIELD",
        on: "void",
        optional: (g, _s, ev) => `${ev.type === "void" ? short(g, ev.card) : "Karakter Web lu"} masuk VOID. Pindahin Silk ke VOID buat naruh karakter itu ke BATTLE?`,
        hint: (g, _s, ev) => worthIt(ev.type === "void" && def(g, ev.card).power > 1000),
        when: (g, s, ev) => ev.type === "void" && ev.side === s.side && ev.card.uid !== s.card.uid && traitHas(g, ev.card, "Web"),
        can: (g, s, ev) => {
          if (ev.type !== "void" || !present(g, s) || !voided(g, s.side).some((c) => c.uid === ev.card.uid)) return false;
          const silk = own(s);
          return canBring(g, s.side, ev.card, "BATTLE") || (silk !== null && isBattle(silk.place) && freeSlots(g, s.side).length === 0);
        },
        *run(g, s, ev) {
          if (ev.type !== "void") return;
          pruneSelf(g, s);
          const unit = yield* bring(g, s.side, ev.card, "BATTLE");
          if (unit && level(g, unit) >= 4) yield* discardOne(g, s, anyCard, drop);
        },
      },
    ],
  }],
  ["SP01-071", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "BATTLE",
      on: "powerMinus",
      when: (_g, s, ev) => ev.type === "powerMinus" && host(s)?.card.uid === ev.uid && ev.by !== undefined && ev.by !== s.side,
      can: (g, s) => present(g, s),
      *run(g, s) {
        if (s.unit) yield* weaken(g, s, power(g, s.unit), foeField(g, s));
      },
    }],
    actions: [{
      zone: "HAND",
      label: "pasang kartu ini ke 1 karakter Human lu, lalu 1 karakter lawan Lv -3",
      counter: true,
      can: (g, s) => hosts(g, s, mine(g, s)).some((u) => unitTrait(g, u, "Human")),
      hint: () => 0,
      *run(g, s) {
        const to = yield* attachSelf(g, s, mine(g, s).filter((u) => unitTrait(g, u, "Human")), (u) => power(g, u) / 1000 + (isBattle(u.place) ? 2 : 0));
        if (!to) return;
        const foe = yield* pickUnit(g, s, "Siapa yang Lv-nya turun 3?", foes(g, s), (u) => level(g, u));
        if (foe) addMod(g, foe, "level", -3, s.side);
      },
    }],
  }],
  ["SP01-072", {
    actions: [{
      zone: "BATTLE",
      label: "pindahin 1 karakter Web atau Archenemy lu dari BATTLE ke BASE, lalu ambil 1 kartu",
      times: 1,
      can: (g, s) => movableArch(g, s).length > 0,
      hint: () => 2,
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Siapa yang pindah ke BASE?", movableArch(g, s), ownLoss(g));
        if (unit && (yield* moveOnce(g, s, unit))) draw(g, s.side, 1);
      },
    }],
  }],
  ["SP01-073", {
    autos: [modsIn("BATTLE", (g, s) => {
      const unit = own(s);
      return unit && foes(g, s).some((u) => unitTrait(g, u, "Web")) ? [{ target: unit, stat: "power", op: "add", value: -3000 }] : [];
    })],
  }],
  ["SP01-074", {
    triggers: [millWhenAttached(2)],
    actions: [{
      zone: "BATTLE",
      label: "buang 1 karakter Web dari tangan, lalu 1 kartu tertutup lawan masuk RETREAT secara acak",
      times: 1,
      can: (g, s) => inHand(g, s.side, withTrait(g, "Web")).length > 0,
      hint: (g, s) => (foeSet(g, s).length > 0 ? 3 : -5),
      *run(g, s) {
        const paid = yield* discardOne(g, s, withTrait(g, "Web"), drop);
        if (paid) retreatRandomSet(g, s, 1);
      },
    }],
  }],
  ["SP01-075", {
    actions: [{
      zone: "BACK",
      label: "pindahin 1 Human dari tangan ke VOID, lalu boleh taruh 1 karakter bernama sama dari tangan atau RETREAT ke FIELD",
      times: 1,
      can: (g, s) => inHand(g, s.side, withTrait(g, "Human")).length > 0,
      hint: (g, s) => {
        const names = [...inHand(g, s.side), ...grave(g, s.side)].map((c) => def(g, c).name);
        return inHand(g, s.side, withTrait(g, "Human")).some((c) => names.filter((n) => n === def(g, c).name).length > 1) ? 12 : -5;
      },
      *run(g, s) {
        const gone = yield* discardOne(g, s, withTrait(g, "Human"), pruneFromHand);
        if (!gone) return;
        const same = (c: Card): boolean => def(g, c).name === def(g, gone).name;
        yield* bringOne(g, s, "Kartu mana yang ditaruh ke FIELD?", [...inHand(g, s.side, same), ...grave(g, s.side, same)], "FIELD", "Nggak usah");
      },
    }],
  }],
  ["SP01-076", {
    actions: [{
      zone: "RETREAT",
      label: "masukin 1 kartu Human lu di BATTLE ke RETREAT, lalu taruh kartu ini dari RETREAT ke BATTLE",
      can: (g, s) => humanCards(g, s).length > 0,
      hint: () => -2,
      *run(g, s) {
        const cards = humanCards(g, s);
        const options = cards.map(({ unit, card }): Option => ({
          id: `c${card.uid}`,
          label: unit.card === card ? `${short(g, card)} di ${placeLabel[unit.place]}` : `${short(g, card)} yang terpasang di ${short(g, unit.card)}`,
          hint: unit.card === card ? ownLoss(g)(unit) : -0.5,
          uids: [card.uid],
        }));
        const id = yield* ask(g, s.side, "target", "Kartu Human mana yang masuk RETREAT?", options, { source: s.card.no });
        const paid = cards.find(({ card }) => `c${card.uid}` === id);
        if (!paid) return;
        if (paid.unit.card === paid.card) retreatUnit(g, paid.unit, "effect", s.side);
        else removeAttached(g, paid.unit, paid.card, "RETREAT", s.side);
        yield* bring(g, s.side, s.card, "BATTLE");
      },
    }],
    triggers: [{
      zone: "BATTLE",
      on: "attacked",
      when: (_g, s, ev) => self(s, ev) && !s.attached,
      *run(g, s, ev) {
        const attacker = ev.type === "attacked" ? still(g, ev.attacker) : undefined;
        if (attacker && targetable(g, s, attacker)) grant(g, attacker, "+ASSAULT", s.side);
      },
    }],
  }],
  ["SP01-077", {
    autos: [flagsIn("FIELD", (_g, s) => {
      const unit = host(s);
      return unit ? [{ target: unit, flag: "frontOnly" }] : [];
    })],
    actions: [{
      zone: "HAND",
      label: "buang kartu ini, lalu pindahin semua Web dari RETREAT ke VOID atau sebaliknya",
      counter: true,
      can: () => true,
      hint: () => -3,
      *run(g, s) {
        discardFromHand(g, s.card);
        const [dead, gone] = [webGrave(g, s.side), voided(g, s.side, withTrait(g, "Web"))];
        const id = yield* ask(g, s.side, "target", "Pilih satu", [
          { id: "void", label: `Pindahin ${dead.length} Web dari RETREAT ke VOID`, hint: 0 },
          { id: "retreat", label: `Pindahin ${gone.length} Web dari VOID ke RETREAT`, hint: gone.length },
        ], { source: s.card.no });
        if (id === "void") dead.forEach((c) => pruneFromRetreat(g, c, s.side));
        else gone.forEach((c) => cardToRetreat(g, c));
      },
    }],
  }],
  ["SP01-078", {
    actions: [{
      zone: "BASE",
      label: "taruh 1 karakter Web dari RETREAT tertutup ke BASE, lalu kartu ini jadi tertutup",
      times: 1,
      can: (g, s) => webGrave(g, s.side).length > 0 && base(g, s.side).length < BASE_LIMIT,
      hint: () => 6,
      *run(g, s) {
        const card = yield* pickCard(g, s, "Karakter Web mana yang ditaruh tertutup?", webGrave(g, s.side), lowHint(g));
        if (card && hideCard(g, s.side, card)) coverSelf(g, s);
      },
    }],
  }],
  ["SP01-079", {
    costLocks: [{ zone: "FIELD", locks: (g, s, unit) => host(s) === unit && level(g, unit) <= 3 }],
    triggers: [{
      zone: "VOID",
      on: "void",
      when: (_g, s, ev) => ev.type === "void" && ev.card.uid === s.card.uid,
      can: (g, s) => hittable(g, s, foes(g, s)).length > 0,
      *run(g, s) {
        yield* weaken(g, s, 1000);
      },
    }],
  }],
  ["SP01-080", {
    triggers: [
      {
        zone: "BATTLE",
        on: "enter",
        optional: "Pindahin 1 karakter lawan Lv3 ke bawah dari BATTLE ke BASE-nya?",
        hint: () => 1,
        when: (_g, s, ev) => called(s, ev),
        can: (g, s) => hittable(g, s, foes(g, s)).some((u) => level(g, u) <= 3),
        miss: () => "nggak ada karakter lawan Lv3 ke bawah di BATTLE",
        *run(g, s) {
          const unit = yield* pickUnit(g, s, fullNote(g, other(s.side), "Siapa yang dipindah ke BASE?"), foes(g, s).filter((u) => level(g, u) <= 3), threat(g));
          if (unit) sendToBase(g, unit, s.side);
        },
      },
      {
        zone: "BASE",
        on: "enter",
        optional: "Pindahin 1 karakter lawan Lv3 ke bawah dari BASE ke BATTLE-nya?",
        hint: () => -1,
        when: (_g, s, ev) => called(s, ev),
        can: (g, s) => hittable(g, s, foeBase(g, s)).some((u) => level(g, u) <= 3) && freeSlots(g, other(s.side)).length > 0,
        miss: () => "nggak ada karakter lawan Lv3 ke bawah di BASE yang bisa pindah",
        *run(g, s) {
          const unit = yield* pickUnit(g, s, "Siapa yang dipindah ke BATTLE?", foeBase(g, s).filter((u) => level(g, u) <= 3), (u) => -threat(g)(u));
          if (unit) relocate(g, unit, yield* pickPlace(g, s.side, unit.card, freeSlots(g, unit.side)));
        },
      },
    ],
  }],
]);
