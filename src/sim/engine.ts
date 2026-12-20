import {
  BASE_LIMIT,
  GOAL,
  SLOTS,
  distance,
  hasFreeHand,
  isBattle,
  isWing,
  other,
  placeLabel,
  type Card,
  type CardDef,
  type DecisionKind,
  type Dest,
  type Game,
  type GameEvent,
  type LeaveReason,
  type LogEntry,
  type Modifier,
  type Option,
  type Origin,
  type Place,
  type Player,
  type Side,
  type Slot,
  type Stat,
  type Steps,
  type Unit,
} from "./model.js";

export type Zone = "FIELD" | "BATTLE" | "BASE" | "FRONT" | "WING" | "BACK" | "HAND" | "RETREAT" | "VOID";
export type Source = { side: Side; card: Card; zone: Place | "HAND" | "RETREAT" | "VOID"; unit: Unit | null; attached: boolean; as?: string };
export type AutoMod = { target: Unit; stat: Stat; op: "add" | "set"; value: number };
export type Keyword = "UNIQUE" | "COUNTER" | "BLOCK" | "ONSLAUGHT" | "DOUBLE ATTACK" | "ASSAULT" | "AIR STRIKE";
export type UnitFlag =
  | `+${Keyword}`
  | `-${Keyword}`
  | `as:${string}`
  | "fresh"
  | "silent"
  | "silentAttached"
  | "noAttack"
  | "noMove"
  | "noCost"
  | "noCounterStep"
  | "bothLoseSafe"
  | "charOnly"
  | "extraCharOnly"
  | "lv6Only"
  | "frontOnly";
export type AutoFlag = { target: Unit; flag: UnitFlag };

export type AutoEffect = { zone: Zone; mods?: (g: Game, s: Source) => AutoMod[]; flags?: (g: Game, s: Source) => AutoFlag[] };
export type HandEffect = { zone: Zone; level?: (g: Game, s: Source, card: Card) => number; keywords?: (g: Game, s: Source, card: Card) => Keyword[] };
export type CutEffect = { zone: Zone; change: (g: Game, s: Source, unit: Unit, amount: number) => number };
export type DistanceEffect = { zone: Zone; gap: (g: Game, s: Source, attacker: Unit, foe: Unit) => number | null };
export type Immunity = { zone: Zone; blocks: (g: Game, s: Source, unit: Unit, from: Source) => boolean };
export type CostLock = { zone: Zone; locks: (g: Game, s: Source, unit: Unit) => boolean };
export type Trigger = {
  zone: Zone;
  on: GameEvent["type"] | readonly GameEvent["type"][];
  optional?: string | ((g: Game, s: Source, ev: GameEvent) => string);
  hint?: (g: Game, s: Source, ev: GameEvent) => number;
  once?: boolean;
  lasting?: boolean;
  when: (g: Game, s: Source, ev: GameEvent) => boolean;
  can?: (g: Game, s: Source, ev: GameEvent) => boolean;
  miss?: (g: Game, s: Source) => string;
  run: (g: Game, s: Source, ev: GameEvent) => Steps;
};
export type Activated = {
  zone: Zone;
  label: string;
  times?: number;
  counter?: boolean;
  can: (g: Game, s: Source) => boolean;
  hint?: (g: Game, s: Source) => number;
  run: (g: Game, s: Source) => Steps;
};
export type Script = {
  keywords?: Keyword[];
  autos?: AutoEffect[];
  triggers?: Trigger[];
  actions?: Activated[];
  hand?: HandEffect[];
  cuts?: CutEffect[];
  distances?: DistanceEffect[];
  immune?: Immunity[];
  costLocks?: CostLock[];
  noCall?: boolean;
  lockLevelSix?: boolean;
  shieldsHost?: boolean;
};

export type Target = { slot: Slot; uid: number | null; unit?: Unit | undefined; air?: boolean };
export type Clash = { attacker: Unit; target: Target; answered: boolean };
type Pending = { source: Source; index: number; event: GameEvent };
type Runtime = {
  scripts: ReadonlyMap<string, Script>;
  queues: WeakMap<Game, Pending[]>;
  acting: WeakMap<Game, Source>;
  clashes: WeakMap<Game, Clash>;
};

const runtime: Runtime = { scripts: new Map(), queues: new WeakMap(), acting: new WeakMap(), clashes: new WeakMap() };
export const installScripts = (scripts: ReadonlyMap<string, Script>): void => {
  runtime.scripts = scripts;
};
export const hasScript = (no: string): boolean => runtime.scripts.has(no);
export const script = (no: string): Script => {
  const found = runtime.scripts.get(no);
  if (!found) throw new Error(`Efek ${no} belum ditulis`);
  return found;
};

const scriptOf = (s: Source): Script => script(s.as ?? s.card.no);
const effectKey = (s: Source, index: number): string => (s.as ? `${s.as}.${index}` : `${index}`);
const actingUid = (g: Game): { source?: number } => {
  const source = runtime.acting.get(g);
  return source ? { source: source.card.uid } : {};
};
export const clashOf = (g: Game): Clash | null => runtime.clashes.get(g) ?? null;
export const setClash = (g: Game, clash: Clash | null): void => {
  if (clash) runtime.clashes.set(g, clash);
  else runtime.clashes.delete(g);
};

export const GAME_OVER = Symbol("game over");

export const def = (g: Game, card: Card): CardDef => {
  const found = g.cards.get(card.no);
  if (!found) throw new Error(`Kartu ${card.no} tidak ada`);
  return found;
};
export const short = (g: Game, card: Card): string => {
  const match = /^\[(.+?)\]\s*(.+)$/.exec(def(g, card).name);
  return match ? `${match[2]} (${match[1]})` : def(g, card).name;
};
export const unitName = (g: Game, unit: Unit): string => (unit.faceDown ? "kartu tertutup" : short(g, unit.card));
export const player = (g: Game, side: Side): Player => g.state.players[side];
export const nameHas = (g: Game, card: Card, part: string): boolean => def(g, card).name.includes(part);
export const traitHas = (g: Game, card: Card, part: string): boolean => def(g, card).traits.some((t) => t.includes(part));
export const isBot = (g: Game, card: Card): boolean => nameHas(g, card, "Doombot") || nameHas(g, card, "Buster");

export const say = (g: Game, side: Side, tone: LogEntry["tone"], text: string, extra: Partial<LogEntry> = {}): void =>
  g.log({ turn: g.state.turn, side, tone, text, ...extra });

export const battle = (g: Game, side: Side): Unit[] => player(g, side).units.filter((u) => u.place !== "BASE");
export const base = (g: Game, side: Side): Unit[] => player(g, side).units.filter((u) => u.place === "BASE");
export const at = (g: Game, side: Side, slot: Slot): Unit | undefined => player(g, side).units.find((u) => u.place === slot);
export const freeSlots = (g: Game, side: Side): Slot[] => SLOTS.filter((slot) => !at(g, side, slot));
export const freePlaces = (g: Game, side: Side): Place[] => [
  ...freeSlots(g, side),
  ...(base(g, side).length < BASE_LIMIT ? (["BASE"] as const) : []),
];
export const findUnit = (g: Game, uid: number): Unit | undefined =>
  [...g.state.players[0].units, ...g.state.players[1].units].find((u) => u.card.uid === uid);

const printed = (g: Game, unit: Unit, stat: Stat): number => def(g, unit.card)[stat];
export const stat = (g: Game, unit: Unit, which: Stat): number => {
  if (unit.faceDown) return which === "level" ? 1 : 0;
  const mods = [...unit.mods, ...unit.autos].filter((m) => m.stat === which).sort((a, b) => a.stamp - b.stamp);
  const total = mods.reduce((value, m) => (m.op === "set" ? m.value : value + m.value), printed(g, unit, which));
  return Math.max(0, total);
};
export const level = (g: Game, unit: Unit): number => stat(g, unit, "level");
export const power = (g: Game, unit: Unit): number => stat(g, unit, "power");
export const range = (g: Game, unit: Unit): number => stat(g, unit, "range");
export const total = (values: number[]): number => values.reduce((a, b) => a + b, 0);

const zoneFits = (zone: Zone, where: Source["zone"]): boolean => {
  if (zone === where) return true;
  if (where === "HAND" || where === "RETREAT" || where === "VOID") return false;
  if (zone === "FIELD") return true;
  if (zone === "BATTLE") return isBattle(where);
  if (zone === "WING") return isWing(where);
  return false;
};

export const hasFlag = (unit: Unit, flag: UnitFlag): boolean => unit.autoFlags.includes(flag) || unit.flags.some((f) => f.name === flag);
export const setFlag = (g: Game, unit: Unit, flag: UnitFlag, until = g.state.turn): void => {
  unit.flags.push({ name: flag, until });
};
const borrowed = (unit: Unit): string[] => unit.flags.flatMap((f) => (f.name.startsWith("as:") ? [f.name.slice(3)] : []));
const unitSources = (unit: Unit): Source[] => {
  if (unit.faceDown) return [];
  const own: Source = { side: unit.side, card: unit.card, zone: unit.place, unit, attached: false };
  return [
    ...(hasFlag(unit, "silent") ? [] : [own, ...borrowed(unit).map((as) => ({ ...own, as }))]),
    ...(hasFlag(unit, "silentAttached") ? [] : unit.attached.map((card): Source => ({ side: unit.side, card, zone: unit.place, unit, attached: true }))),
  ];
};
export const fieldSources = (g: Game, side: Side): Source[] => player(g, side).units.flatMap(unitSources);
const everySource = (g: Game): Source[] => [...fieldSources(g, 0), ...fieldSources(g, 1)];
const pileSources = (g: Game, side: Side): Source[] => {
  const p = player(g, side);
  const from = (cards: Card[], zone: "HAND" | "RETREAT" | "VOID"): Source[] =>
    cards.map((card) => ({ side, card, zone, unit: null, attached: false }));
  return [...from(p.hand, "HAND"), ...from(p.retreat, "RETREAT"), ...from(p.void, "VOID")].filter(({ card }) => {
    const { triggers, actions, hand } = script(card.no);
    return triggers !== undefined || actions !== undefined || hand !== undefined;
  });
};

const printedKeyword = (no: string, word: Keyword): boolean => (script(no).keywords ?? []).includes(word);
export const keyword = (_g: Game, unit: Unit, word: Keyword): boolean => {
  if (unit.faceDown) return false;
  if (word === "UNIQUE") return printedKeyword(unit.card.no, word);
  if (hasFlag(unit, "silent") || hasFlag(unit, `-${word}`)) return false;
  return hasFlag(unit, `+${word}`) || [unit.card.no, ...borrowed(unit)].some((no) => printedKeyword(no, word));
};

const handSources = (g: Game, card: Card): Source[] => [
  { side: card.owner, card, zone: "HAND", unit: null, attached: false },
  ...fieldSources(g, card.owner),
];
const handEffects = (g: Game, card: Card): { effect: HandEffect; source: Source }[] =>
  handSources(g, card).flatMap((source) => (scriptOf(source).hand ?? []).filter((effect) => zoneFits(effect.zone, source.zone)).map((effect) => ({ effect, source })));
export const handLevel = (g: Game, card: Card): number =>
  Math.max(0, handEffects(g, card).reduce((sum, { effect, source }) => sum + (effect.level?.(g, source, card) ?? 0), def(g, card).level));
export const handKeyword = (g: Game, card: Card, word: Keyword): boolean =>
  printedKeyword(card.no, word) || handEffects(g, card).some(({ effect, source }) => effect.keywords?.(g, source, card).includes(word));

export const shielded = (_g: Game, unit: Unit, by: Side, sourceLevel: number): boolean =>
  by !== unit.side &&
  !unit.faceDown &&
  !hasFlag(unit, "silentAttached") &&
  unit.attached.some((card) => script(card.no).shieldsHost) &&
  unit.attached.length === sourceLevel;

const sourceLevel = (g: Game, s: Source): number =>
  s.unit && !s.attached ? level(g, s.unit) : def(g, s.card).level;

const immuneTo = (g: Game, unit: Unit, from: Source): boolean =>
  unitSources(unit).some((s) => (scriptOf(s).immune ?? []).some((rule) => zoneFits(rule.zone, s.zone) && rule.blocks(g, s, unit, from)));
export const sourceLv = sourceLevel;
export const targetable = (g: Game, s: Source, unit: Unit): boolean => !shielded(g, unit, s.side, sourceLevel(g, s)) && !immuneTo(g, unit, s);

type Continuous = { mods: Map<Unit, Modifier[]>; flags: Map<Unit, string[]> };
const currentAutos = (g: Game): Continuous => {
  const mods = new Map<Unit, Modifier[]>();
  const flags = new Map<Unit, string[]>();
  for (const s of everySource(g)) {
    (scriptOf(s).autos ?? []).forEach((auto, index) => {
      if (!zoneFits(auto.zone, s.zone)) return;
      for (const mod of auto.mods?.(g, s) ?? []) {
        if (mod.op === "add" && mod.value === 0) continue;
        if (!targetable(g, s, mod.target)) continue;
        const cut = mod.stat === "power" && mod.op === "add" && mod.value < 0;
        const value = cut ? -cutSize(g, mod.target, -mod.value) : mod.value;
        if (cut && value === 0) continue;
        const list = mods.get(mod.target) ?? [];
        list.push({ stat: mod.stat, op: mod.op, value, by: s.side, stamp: 0, key: `${s.card.uid}:${effectKey(s, index)}:${mod.stat}` });
        mods.set(mod.target, list);
      }
      for (const { target, flag } of auto.flags?.(g, s) ?? []) {
        if (!targetable(g, s, target)) continue;
        flags.set(target, [...(flags.get(target) ?? []), flag]);
      }
    });
  }
  return { mods, flags };
};

const signature = (g: Game): string =>
  g.state.players
    .flatMap((p) => p.units.map((u) => `${u.card.uid}=${u.autos.map((m) => `${m.key}:${m.value}`).join(",")}/${u.autoFlags.join(",")}`))
    .join("|");

type Rise = { unit: Unit; stat: "power" | "range"; amount: number; by: Side };
const recompute = (g: Game): { weakened: Map<Unit, Side>; risen: Rise[] } => {
  const weakened = new Map<Unit, Side>();
  const risen: Rise[] = [];
  for (let pass = 0; pass < 6; pass++) {
    const before = signature(g);
    const { mods, flags } = currentAutos(g);
    for (const p of g.state.players) {
      for (const unit of p.units) {
        const own = (mod: Modifier): number => (mod.key?.startsWith(`${unit.card.uid}:`) ? 0 : 1);
        const fresh = (mods.get(unit) ?? []).sort((x, y) => own(x) - own(y));
        unit.autoFlags = flags.get(unit) ?? [];
        unit.autos = fresh.map((mod) => {
          const old = unit.autos.find((m) => m.key === mod.key);
          const was = old?.value ?? 0;
          if (mod.stat === "power" && mod.op === "add" && mod.value < Math.min(0, was)) weakened.set(unit, mod.by);
          if (mod.stat !== "level" && mod.op === "add" && mod.value > Math.max(0, was) && !hasFlag(unit, "fresh")) {
            risen.push({ unit, stat: mod.stat, amount: mod.value - Math.max(0, was), by: mod.by });
          }
          if (old) return { ...mod, stamp: old.stamp };
          if (mod.op === "set") unit.mods = unit.mods.filter((m) => m.stat !== mod.stat);
          return { ...mod, stamp: ++g.state.stamp };
        });
      }
    }
    if (signature(g) === before) break;
  }
  for (const p of g.state.players) for (const unit of p.units) unit.flags = unit.flags.filter((f) => f.name !== "fresh");
  return { weakened, risen };
};

const listens = (t: Trigger, type: GameEvent["type"]): boolean => (typeof t.on === "string" ? t.on === type : t.on.includes(type));
const triggersFor = (g: Game, s: Source, ev: GameEvent): number[] =>
  (scriptOf(s).triggers ?? []).flatMap((t, index) => {
    if (!listens(t, ev.type) || !zoneFits(t.zone, s.zone)) return [];
    if (t.once && (g.state.uses[`${s.card.uid}:t${effectKey(s, index)}`] ?? 0) > 0) return [];
    return t.when(g, s, ev) ? [index] : [];
  });

const queueOf = (g: Game): Pending[] => {
  const found = runtime.queues.get(g);
  if (found) return found;
  const made: Pending[] = [];
  runtime.queues.set(g, made);
  return made;
};

export const emit = (g: Game, ev: GameEvent): void => {
  const queue = queueOf(g);
  for (const side of [g.state.active, other(g.state.active)]) {
    for (const source of [...fieldSources(g, side), ...pileSources(g, side)]) {
      for (const index of triggersFor(g, source, ev)) queue.push({ source: { ...source }, index, event: ev });
    }
  }
};

export const finish = (g: Game, winner: Side | null, reason: string): never => {
  g.state.winner = winner;
  g.state.endReason = reason;
  say(g, winner ?? g.state.active, "win", winner === null ? `Seri: ${reason}` : `${player(g, winner).name} menang: ${reason}`);
  throw GAME_OVER;
};

const checkDeck = (g: Game, side: Side): void => {
  if (player(g, side).deck.length === 0) finish(g, other(side), `deck ${player(g, side).name} habis`);
};

export const draw = (g: Game, side: Side, count: number): void => {
  const drawn: Card[] = [];
  for (let i = 0; i < count; i++) {
    const card = player(g, side).deck.shift();
    if (!card) break;
    player(g, side).hand.push(card);
    drawn.push(card);
    if (player(g, side).deck.length === 0) break;
  }
  say(g, side, "info", `${player(g, side).name} ambil ${drawn.length} kartu`, {
    secretText: `${player(g, side).name} ambil ${drawn.map((c) => short(g, c)).join(", ")}`,
    secretCards: drawn.map((c) => c.no),
    act: `ambil ${drawn.length}`,
  });
  checkDeck(g, side);
};

export const millTop = (g: Game, side: Side, count: number): number => {
  let moved = 0;
  for (; moved < count; moved++) {
    const card = player(g, side).deck.shift();
    if (!card) break;
    player(g, side).retreat.push(card);
    say(g, side, "effect", `${short(g, card)} dibuang dari atas deck ke RETREAT`, { cards: [card.no], act: "deck → RETREAT" });
    emit(g, { type: "discarded", card, side, from: "DECK", byEffect: true, by: runtime.acting.get(g)?.side ?? side });
    checkDeck(g, side);
  }
  return moved;
};

export const pruneDeck = (g: Game, side: Side, count: number, end: "top" | "bottom" = "top"): Card[] => {
  const moved: Card[] = [];
  while (moved.length < count) {
    const card = end === "top" ? player(g, side).deck.shift() : player(g, side).deck.pop();
    if (!card) break;
    player(g, side).void.push(card);
    moved.push(card);
    say(g, side, "effect", `${short(g, card)} dari ${end === "top" ? "atas" : "bawah"} deck masuk VOID`, { cards: [card.no], act: "deck → VOID" });
    emit(g, { type: "void", card, side, from: "DECK", by: runtime.acting.get(g)?.side ?? side, ...actingUid(g) });
    checkDeck(g, side);
  }
  return moved;
};

export const gainPoint = (g: Game, side: Side, count: number): void => {
  player(g, side).points = Math.min(GOAL, player(g, side).points + count);
  say(g, side, "point", `${player(g, side).name} dapat ${count} Rush Point, jadi ${player(g, side).points}`, { act: `+${count} poin, jadi ${player(g, side).points}` });
  if (player(g, side).points >= GOAL) finish(g, side, "9 Rush Point");
  emit(g, { type: "point", side, count });
};

const forget = (g: Game, uid: number): void => {
  for (const key of Object.keys(g.state.uses)) if (key.startsWith(`${uid}:`)) delete g.state.uses[key];
};
const ownerPile = (g: Game, card: Card, pile: "retreat" | "void" | "hand"): Card[] => player(g, card.owner)[pile];

const detachUnit = (g: Game, unit: Unit): void => {
  const p = player(g, unit.side);
  p.units = p.units.filter((u) => u !== unit);
  forget(g, unit.card.uid);
  unit.attached.forEach((card) => forget(g, card.uid));
};
const dropAttached = (g: Game, unit: Unit, reason: LeaveReason, by: Side): void => {
  const loose = unit.attached;
  unit.attached = [];
  for (const card of loose) {
    ownerPile(g, card, "retreat").push(card);
    emit(g, { type: "followed", card, side: unit.side, to: "RETREAT", reason, by, host: unit.card.uid });
  }
};

export const retreatUnit = (g: Game, unit: Unit, reason: LeaveReason, by: Side, winner?: number): void => {
  const lv = level(g, unit);
  const hidden = unit.faceDown;
  const from = unit.place;
  say(g, unit.side, reason === "fight" ? "fight" : "effect", `${hidden ? `Kartu tertutup (${short(g, unit.card)})` : unitName(g, unit)} masuk RETREAT`, {
    cards: [unit.card.no],
    act: reason === "rule" ? "dikorbankan" : "→ RETREAT",
    lead: reason === "rule",
  });
  detachUnit(g, unit);
  ownerPile(g, unit.card, "retreat").push(unit.card);
  if (!hidden) {
    emit(g, { type: "retreated", card: unit.card, side: unit.side, from, reason, by, level: lv, ...(winner === undefined ? {} : { winner }), ...actingUid(g) });
    emit(g, { type: "left", card: unit.card, side: unit.side, from, to: "RETREAT", by });
  }
  dropAttached(g, unit, reason, by);
};

export const pruneUnit = (g: Game, unit: Unit, by: Side): void => {
  const hidden = unit.faceDown;
  const from = unit.place;
  say(g, by, "effect", `${unitName(g, unit)} masuk VOID`, { cards: [unit.card.no], act: "→ VOID" });
  detachUnit(g, unit);
  ownerPile(g, unit.card, "void").push(unit.card);
  if (!hidden) {
    emit(g, { type: "void", card: unit.card, side: unit.card.owner, from: "FIELD", by, ...actingUid(g) });
    emit(g, { type: "left", card: unit.card, side: unit.side, from, to: "VOID", by });
  }
  dropAttached(g, unit, "effect", by);
};

export const toHand = (g: Game, unit: Unit, by: Side): void => {
  const { attached, place, faceDown } = unit;
  say(g, by, "effect", `${unitName(g, unit)} balik ke tangan`, { cards: faceDown ? [] : [unit.card.no], act: "→ tangan" });
  detachUnit(g, unit);
  unit.attached = [];
  for (const card of [unit.card, ...attached]) ownerPile(g, card, "hand").push(card);
  if (faceDown) return;
  emit(g, { type: "left", card: unit.card, side: unit.side, from: place, to: "HAND", by });
  for (const card of attached) emit(g, { type: "followed", card, side: unit.side, to: "HAND", reason: "effect", by, host: unit.card.uid });
};

const intoDeck = (g: Game, card: Card, end: "top" | "bottom"): void => {
  const { deck } = player(g, card.owner);
  if (end === "top") deck.unshift(card);
  else deck.push(card);
};
export const toDeck = (g: Game, unit: Unit, end: "top" | "bottom", by: Side): void => {
  const { attached, place, faceDown } = unit;
  say(g, by, "effect", `${unitName(g, unit)} balik ke ${end === "top" ? "atas" : "bawah"} deck`, { cards: faceDown ? [] : [unit.card.no], act: `→ ${end === "top" ? "atas" : "bawah"} deck` });
  detachUnit(g, unit);
  unit.attached = [];
  for (const card of [unit.card, ...attached]) {
    intoDeck(g, card, end);
    emit(g, { type: "toDeck", card, side: card.owner, end, from: "FIELD", by });
  }
  if (!faceDown) emit(g, { type: "left", card: unit.card, side: unit.side, from: place, to: "DECK", by });
};

const take = (cards: Card[], card: Card): void => {
  const index = cards.findIndex((c) => c.uid === card.uid);
  if (index < 0) throw new Error(`Kartu ${card.no} tidak ada di tumpukan`);
  cards.splice(index, 1);
};
export const takeFromHand = (g: Game, card: Card): void => take(player(g, card.owner).hand, card);
export const takeFromRetreat = (g: Game, card: Card): void => take(player(g, card.owner).retreat, card);
export const takeFromVoid = (g: Game, card: Card): void => take(player(g, card.owner).void, card);

export const lift = (g: Game, card: Card): Origin => {
  const p = player(g, card.owner);
  const piles: [Origin, Card[]][] = [["HAND", p.hand], ["RETREAT", p.retreat], ["VOID", p.void], ["DECK", p.deck]];
  const found = piles.find(([, cards]) => cards.some((c) => c.uid === card.uid));
  if (!found) throw new Error(`Kartu ${card.no} nggak ada di tumpukan mana pun`);
  take(found[1], card);
  return found[0];
};
const pileName: Record<Origin, string> = { HAND: "tangan", RETREAT: "RETREAT", VOID: "VOID", DECK: "deck", FIELD: "FIELD" };
export const cardToHand = (g: Game, card: Card): void => {
  const from = lift(g, card);
  player(g, card.owner).hand.push(card);
  const named = `${short(g, card)} dari ${pileName[from]} ke tangan`;
  if (from === "DECK") say(g, card.owner, "effect", "1 kartu dari deck ke tangan", { secretText: named, secretCards: [card.no], act: "→ tangan" });
  else say(g, card.owner, "effect", named, { cards: [card.no], act: "→ tangan" });
};
export const cardToRetreat = (g: Game, card: Card): void => {
  const from = lift(g, card);
  player(g, card.owner).retreat.push(card);
  say(g, card.owner, "effect", `${short(g, card)} dari ${pileName[from]} ke RETREAT`, { cards: [card.no], act: "→ RETREAT" });
  if (from === "DECK" || from === "HAND") emit(g, { type: "discarded", card, side: card.owner, from, byEffect: true, by: runtime.acting.get(g)?.side ?? card.owner });
};
export const cardToDeck = (g: Game, card: Card, end: "top" | "bottom", by: Side = card.owner): void => {
  const from = lift(g, card);
  intoDeck(g, card, end);
  const open = from !== "HAND" && from !== "DECK";
  say(g, card.owner, "effect", `${open ? short(g, card) : "1 kartu"} dari ${pileName[from]} balik ke ${end === "top" ? "atas" : "bawah"} deck`, { cards: open ? [card.no] : [], act: "→ deck" });
  emit(g, { type: "toDeck", card, side: card.owner, end, from, by });
};

export const pruneFromHand = (g: Game, card: Card): void => {
  takeFromHand(g, card);
  player(g, card.owner).void.push(card);
  say(g, card.owner, "effect", `${short(g, card)} dibuang dari tangan ke VOID`, { cards: [card.no], act: "tangan → VOID" });
  emit(g, { type: "void", card, side: card.owner, from: "HAND", by: card.owner, ...actingUid(g) });
};
export const discardFromHand = (g: Game, card: Card, byEffect = true): void => {
  takeFromHand(g, card);
  player(g, card.owner).retreat.push(card);
  say(g, card.owner, "effect", `${short(g, card)} dibuang dari tangan ke RETREAT`, { cards: [card.no], act: "tangan → RETREAT" });
  emit(g, { type: "discarded", card, side: card.owner, from: "HAND", byEffect, by: runtime.acting.get(g)?.side ?? card.owner });
};
export const pruneFromRetreat = (g: Game, card: Card, by: Side): void => {
  takeFromRetreat(g, card);
  player(g, card.owner).void.push(card);
  say(g, by, "effect", `${short(g, card)} dipindah dari RETREAT ke VOID`, { cards: [card.no], act: "RETREAT → VOID" });
  emit(g, { type: "void", card, side: card.owner, from: "RETREAT", by, ...actingUid(g) });
};

const namesOnField = (g: Game, side: Side, except: Card[]): string[] =>
  player(g, side).units.flatMap((u) =>
    u.faceDown ? [] : [u.card, ...u.attached].filter((c) => !except.some((e) => e.uid === c.uid)).map((c) => def(g, c).name),
  );
export const uniqueAllows = (g: Game, side: Side, card: Card, leaving: Card[] = []): boolean =>
  !printedKeyword(card.no, "UNIQUE") || !namesOnField(g, side, leaving).includes(def(g, card).name);

const makeUnit = (g: Game, side: Side, card: Card, place: Place, faceDown: boolean): Unit => ({
  card,
  side,
  place,
  faceDown,
  attached: [],
  placedTurn: g.state.turn,
  movedTurn: 0,
  attacks: 0,
  extraAttacks: 0,
  mods: [],
  autos: [],
  flags: [{ name: "fresh", until: g.state.turn }],
  autoFlags: [],
});
const announceBase = (g: Game, unit: Unit): void => {
  if (unit.place === "BASE") emit(g, { type: "baseUp", uid: unit.card.uid, side: unit.side, faceDown: unit.faceDown });
};

export const putUnit = (g: Game, side: Side, card: Card, place: Place, byCall: boolean, extra: { from?: Origin; paid?: number } = {}): Unit => {
  const unit = makeUnit(g, side, card, place, false);
  player(g, side).units.push(unit);
  say(g, side, "play", `${short(g, card)} ${byCall ? "dipanggil" : "ditaruh"} ke ${placeLabel[place]}`, { cards: [card.no], act: `masuk ${placeLabel[place]}`, lead: byCall });
  emit(g, { type: "enter", uid: card.uid, side, place, byCall, attached: false, ...extra, ...actingUid(g) });
  announceBase(g, unit);
  return unit;
};
export const deploy = (g: Game, side: Side, card: Card, place: Place): Unit => putUnit(g, side, card, place, false, { from: lift(g, card) });
export const setFaceDown = (g: Game, side: Side, card: Card, quiet = false): void => {
  const unit = makeUnit(g, side, card, "BASE", true);
  player(g, side).units.push(unit);
  announceBase(g, unit);
  if (!quiet) say(g, side, "play", `${player(g, side).name} taruh 1 kartu tertutup di BASE`, { secretText: `${player(g, side).name} taruh ${short(g, card)} tertutup di BASE`, secretCards: [card.no], act: "tertutup di BASE", lead: g.state.phase === "action" });
};
export const setTopOfDeck = (g: Game, side: Side): boolean => {
  if (base(g, side).length >= BASE_LIMIT) return false;
  const card = player(g, side).deck.shift();
  if (!card) return false;
  setFaceDown(g, side, card);
  checkDeck(g, side);
  return true;
};
export const hideCard = (g: Game, side: Side, card: Card): boolean => {
  if (base(g, side).length >= BASE_LIMIT) return false;
  lift(g, card);
  setFaceDown(g, side, card);
  return true;
};
export const flipUp = (g: Game, unit: Unit): boolean => {
  if (!unit.faceDown) return false;
  if (!uniqueAllows(g, unit.side, unit.card)) {
    say(g, unit.side, "effect", `${short(g, unit.card)} cuma ditunjukin, yang UNIQUE udah ada di FIELD`, { cards: [unit.card.no], act: "ditunjukin" });
    emit(g, { type: "revealed", side: unit.side, card: unit.card, from: "BASE" });
    return false;
  }
  Object.assign(unit, { faceDown: false, placedTurn: 0, movedTurn: 0 });
  say(g, unit.side, "effect", `${short(g, unit.card)} dibuka`, { cards: [unit.card.no], act: "dibuka" });
  emit(g, { type: "flipped", uid: unit.card.uid, side: unit.side });
  return true;
};
export const coverUnit = (g: Game, unit: Unit): void => {
  say(g, unit.side, "effect", `${unitName(g, unit)} dibalik jadi tertutup`, { cards: [unit.card.no], act: "jadi tertutup" });
  forget(g, unit.card.uid);
  const by = runtime.acting.get(g)?.side ?? unit.side;
  Object.assign(unit, { faceDown: true, mods: [], autos: [], flags: [], autoFlags: [], attacks: 0, extraAttacks: 0 });
  dropAttached(g, unit, "effect", by);
  emit(g, { type: "covered", uid: unit.card.uid, side: unit.side });
};
const announceMove = (g: Game, unit: Unit, from: Place): void => {
  const kind = isBattle(from) === isBattle(unit.place) ? "battle" : "battleBase";
  emit(g, { type: "moved", uid: unit.card.uid, side: unit.side, from, to: unit.place, kind });
  if (from !== "BASE") announceBase(g, unit);
};
export const relocate = (g: Game, unit: Unit, place: Place): boolean => {
  if (hasFlag(unit, "noMove")) {
    say(g, unit.side, "effect", `${unitName(g, unit)} nggak bisa pindah`, { cards: [unit.card.no], act: "nggak bisa pindah" });
    return false;
  }
  const from = unit.place;
  say(g, unit.side, "effect", `${unitName(g, unit)} pindah ke ${placeLabel[place]}`, { cards: unit.faceDown ? [] : [unit.card.no], act: `pindah ke ${placeLabel[place]}` });
  unit.place = place;
  announceMove(g, unit, from);
  return true;
};
export const takeOver = (g: Game, unit: Unit, side: Side, place: Place): boolean => {
  if (hasFlag(unit, "noMove") || !uniqueAllows(g, side, unit.card)) return false;
  const from = unit.place;
  const old = player(g, unit.side);
  old.units = old.units.filter((u) => u !== unit);
  Object.assign(unit, { side, place });
  player(g, side).units.push(unit);
  say(g, side, "effect", `${unitName(g, unit)} pindah ke ${placeLabel[place]} ${player(g, side).name}`, { cards: [unit.card.no], act: `pindah ke ${player(g, side).name}` });
  emit(g, { type: "moved", uid: unit.card.uid, side, from, to: place, kind: "control" });
  announceBase(g, unit);
  return true;
};
export const swapUnits = (g: Game, a: Unit, b: Unit): boolean => {
  if (a === b || a.side !== b.side || a.faceDown || b.faceDown || hasFlag(a, "noMove") || hasFlag(b, "noMove")) return false;
  [a.card, b.card] = [b.card, a.card];
  say(g, a.side, "effect", `${unitName(g, a)} tukar tempat dengan ${unitName(g, b)}`, { cards: [a.card.no], act: "tukar tempat", to: [b.card.no] });
  const kind = isBattle(a.place) === isBattle(b.place) ? "battle" : "battleBase";
  emit(g, { type: "moved", uid: a.card.uid, side: a.side, from: b.place, to: a.place, kind });
  emit(g, { type: "moved", uid: b.card.uid, side: b.side, from: a.place, to: b.place, kind });
  return true;
};
export const swapHost = (g: Game, unit: Unit, card: Card): boolean => {
  if (hasFlag(unit, "noMove")) return false;
  const old = unit.card;
  unit.attached = unit.attached.map((c) => (c.uid === card.uid ? old : c));
  unit.card = card;
  say(g, unit.side, "effect", `${short(g, card)} tukar tempat dengan ${short(g, old)}`, { cards: [card.no], act: "tukar tempat", to: [old.no] });
  emit(g, { type: "moved", uid: card.uid, side: unit.side, from: unit.place, to: unit.place, kind: "swap" });
  return true;
};

export const canAttach = (g: Game, card: Card, host: Unit): boolean => !host.faceDown && host.card.uid !== card.uid && uniqueAllows(g, host.side, card, [card]);
const announceAttach = (g: Game, card: Card, host: Unit, from: Origin, fromPlace?: Place): void => {
  say(g, card.owner, "effect", `${short(g, card)} dipasang ke ${unitName(g, host)}`, { cards: [card.no], act: "dipasang ke", to: [host.card.no] });
  if (from !== "FIELD") emit(g, { type: "enter", uid: card.uid, side: host.side, place: host.place, byCall: false, attached: true, from, host: host.card.uid, ...actingUid(g) });
  emit(g, { type: "attached", uid: card.uid, card, side: host.side, host: host.card.uid, from, by: runtime.acting.get(g)?.side ?? card.owner, ...(fromPlace ? { fromPlace } : {}) });
};
export const attach = (g: Game, card: Card, host: Unit, from: Origin = "HAND"): void => {
  host.attached.push(card);
  announceAttach(g, card, host, from);
};
export const attachCard = (g: Game, card: Card, host: Unit): void => attach(g, card, host, lift(g, card));
export const attachUnit = (g: Game, unit: Unit, host: Unit): boolean => {
  if (hasFlag(unit, "noMove")) return false;
  const p = player(g, unit.side);
  p.units = p.units.filter((u) => u !== unit);
  host.attached.push(unit.card);
  announceAttach(g, unit.card, host, "FIELD", unit.place);
  dropAttached(g, unit, "effect", runtime.acting.get(g)?.side ?? unit.side);
  return true;
};
export const reattach = (g: Game, card: Card, from: Unit, host: Unit): void => {
  from.attached = from.attached.filter((c) => c.uid !== card.uid);
  host.attached.push(card);
  announceAttach(g, card, host, "FIELD", from.place);
};
export const removeAttached = (g: Game, host: Unit, card: Card, to: Dest, by: Side): void => {
  host.attached = host.attached.filter((c) => c.uid !== card.uid);
  forget(g, card.uid);
  if (to === "DECK") intoDeck(g, card, "bottom");
  else ownerPile(g, card, to === "RETREAT" ? "retreat" : to === "VOID" ? "void" : "hand").push(card);
  say(g, by, "effect", `${short(g, card)} lepas dari ${unitName(g, host)}, masuk ${to === "HAND" ? "tangan" : to}`, { cards: [card.no], act: `→ ${to === "HAND" ? "tangan" : to}` });
  emit(g, { type: "unattached", card, side: host.side, to, by, host: host.card.uid, ...actingUid(g) });
  if (to === "VOID") emit(g, { type: "void", card, side: card.owner, from: "FIELD", by, ...actingUid(g) });
  if (to === "DECK") emit(g, { type: "toDeck", card, side: card.owner, end: "bottom", from: "FIELD", by });
};
export const detach = (g: Game, host: Unit, card: Card, place: Place, side: Side = host.side): Unit => {
  host.attached = host.attached.filter((c) => c.uid !== card.uid);
  const unit: Unit = { ...makeUnit(g, side, card, place, false), placedTurn: 0 };
  player(g, side).units.push(unit);
  say(g, host.side, "effect", `${short(g, card)} lepas dari ${unitName(g, host)} ke ${placeLabel[place]}`, { cards: [card.no], act: `lepas ke ${placeLabel[place]}` });
  const kind = side !== host.side ? "control" : isBattle(host.place) === isBattle(place) ? "detach" : "battleBase";
  emit(g, { type: "moved", uid: card.uid, side, from: host.place, to: place, kind });
  announceBase(g, unit);
  return unit;
};

export const swapIn = (g: Game, side: Side, card: Card, unit: Unit, old: Card = unit.card): void => {
  const under = unit.card.uid !== old.uid;
  const lv = under ? def(g, old).level : level(g, unit);
  const from = lift(g, card);
  forget(g, old.uid);
  if (from === "DECK") intoDeck(g, old, "top");
  else ownerPile(g, old, from === "RETREAT" ? "retreat" : from === "VOID" ? "void" : "hand").push(old);
  if (under) unit.attached = unit.attached.map((c) => (c.uid === old.uid ? card : c));
  else Object.assign(unit, { card, placedTurn: g.state.turn });
  say(g, side, "effect", `${short(g, card)} tukar tempat dengan ${short(g, old)}`, { cards: [card.no], act: "gantiin", to: [old.no] });
  emit(g, { type: "enter", uid: card.uid, side, place: unit.place, byCall: false, attached: under, from, ...(under ? { host: unit.card.uid } : {}), ...actingUid(g) });
  if (from !== "RETREAT") return;
  if (under) emit(g, { type: "unattached", card: old, side: unit.side, to: "RETREAT", by: side, host: unit.card.uid, ...actingUid(g) });
  else emit(g, { type: "retreated", card: old, side: unit.side, from: unit.place, reason: "effect", by: side, level: lv, ...actingUid(g) });
};
export const swapFromHand = swapIn;

const deepCutKey = (side: Side): string => `deepCut:${side}`;
export const deepenFrontCuts = (g: Game, side: Side, extra: number): void => {
  g.state.memo[deepCutKey(side)] = (g.state.memo[deepCutKey(side)] ?? 0) + extra;
};
const cutSize = (g: Game, unit: Unit, amount: number): number => {
  const start = amount + (unit.place === "FRONT" ? (g.state.memo[deepCutKey(unit.side)] ?? 0) : 0);
  const changed = everySource(g).reduce(
    (size, s) => (scriptOf(s).cuts ?? []).reduce((now, rule) => (zoneFits(rule.zone, s.zone) ? rule.change(g, s, unit, now) : now), size),
    start,
  );
  return Math.max(0, changed);
};

export const addMod = (g: Game, unit: Unit, which: Stat, asked: number, by: Side, op: "add" | "set" = "add"): void => {
  const cut = which === "power" && op === "add" && asked < 0;
  const value = cut ? -cutSize(g, unit, -asked) : asked;
  if (unit.faceDown || (op === "add" && value === 0)) return;
  if (op === "set") unit.mods = unit.mods.filter((m) => m.stat !== which);
  unit.mods.push({ stat: which, op, value, by, stamp: ++g.state.stamp });
  const label = { power: "Power", range: "R", level: "Lv" }[which];
  const change = `${label} ${op === "set" ? "jadi " : value > 0 ? "+" : ""}${value}`;
  say(g, by, "effect", `${unitName(g, unit)} ${change} giliran ini`, { cards: [unit.card.no], act: change });
  if (cut) emit(g, { type: "powerMinus", uid: unit.card.uid, side: unit.side, place: unit.place, by, ...actingUid(g) });
  if (which !== "level" && op === "add" && value > 0) emit(g, { type: "powerPlus", uid: unit.card.uid, side: unit.side, place: unit.place, stat: which, amount: value, by });
};
const flagLabel = (flag: UnitFlag): string => {
  if (flag.startsWith("+")) return `dapat ${flag.slice(1)}`;
  if (flag.startsWith("-")) return `kehilangan ${flag.slice(1)}`;
  if (flag.startsWith("as:")) return "dapat efek kartu lain";
  return { noAttack: "nggak bisa nyerang", noMove: "nggak bisa pindah", silent: "kehilangan efek", noCost: "nggak bisa dikorbankan" }[flag as string] ?? "kena efek";
};
export const grant = (g: Game, unit: Unit, flag: UnitFlag, by: Side): void => {
  if (unit.faceDown) return;
  setFlag(g, unit, flag);
  say(g, by, "effect", `${unitName(g, unit)} ${flagLabel(flag)} giliran ini`, { cards: [unit.card.no], act: flagLabel(flag) });
};

export const settle = (g: Game): void => {
  for (let guard = 0; guard < 20; guard++) {
    const { weakened, risen } = recompute(g);
    for (const [unit, by] of weakened) emit(g, { type: "powerMinus", uid: unit.card.uid, side: unit.side, place: unit.place, by });
    for (const { unit, stat: which, amount, by } of risen) emit(g, { type: "powerPlus", uid: unit.card.uid, side: unit.side, place: unit.place, stat: which, amount, by });
    const doomed = g.state.players.flatMap((p) => p.units).filter((u) => !u.faceDown && power(g, u) <= 0);
    if (doomed.length === 0) {
      if (g.state.phase !== "setup") for (const side of [g.state.active, other(g.state.active)]) checkDeck(g, side);
      return;
    }
    for (const unit of doomed) {
      const enemyCut = [...unit.mods, ...unit.autos].some((m) => m.stat === "power" && m.value < 0 && m.by !== unit.side);
      retreatUnit(g, unit, "effect", enemyCut ? other(unit.side) : unit.side);
    }
  }
};

const gapTo = (g: Game, attacker: Unit, slot: Slot, foe?: Unit): number => {
  if (!isBattle(attacker.place)) return Infinity;
  const plain = distance(attacker.place, slot);
  if (!foe) return plain;
  for (const s of [...unitSources(attacker), ...unitSources(foe)]) {
    for (const rule of scriptOf(s).distances ?? []) {
      const changed = zoneFits(rule.zone, s.zone) ? rule.gap(g, s, attacker, foe) : null;
      if (changed !== null) return changed;
    }
  }
  return plain;
};
export const distanceBetween = gapTo;
const allowed = (g: Game, attacker: Unit, target: Target, nth: number): boolean => {
  if (target.uid === null && (hasFlag(attacker, "charOnly") || (hasFlag(attacker, "extraCharOnly") && nth > 1))) return false;
  if (hasFlag(attacker, "lv6Only") && !(target.unit && level(g, target.unit) === 6)) return false;
  return !hasFlag(attacker, "frontOnly") || target.slot === "FRONT";
};
export const reachable = (g: Game, attacker: Unit, nth = attacker.attacks): Target[] => {
  if (!isBattle(attacker.place) || attacker.faceDown || hasFlag(attacker, "noAttack")) return [];
  const reach = range(g, attacker);
  const air = keyword(g, attacker, "AIR STRIKE");
  return SLOTS.flatMap((slot): Target[] => {
    const unit = at(g, other(attacker.side), slot);
    if (!unit) return gapTo(g, attacker, slot) <= reach ? [{ slot, uid: null }] : [];
    return [
      ...(gapTo(g, attacker, slot, unit) <= reach ? [{ slot, uid: unit.card.uid, unit }] : []),
      ...(air && gapTo(g, attacker, slot) <= reach ? [{ slot, uid: null, air: true }] : []),
    ];
  }).filter((target) => allowed(g, attacker, target, nth));
};
export const noteAttack = (g: Game, attacker: Unit, target: Target): void => {
  g.state.attackLog.push({ attacker: attacker.card.uid, target: target.uid, slot: target.slot });
};
export const redirect = (g: Game, target: Target): void => {
  const clash = clashOf(g);
  if (!clash) return;
  clash.target = target;
  noteAttack(g, clash.attacker, target);
  say(g, other(clash.attacker.side), "fight", `Serangan dialihkan ke ${target.unit ? unitName(g, target.unit) : `slot kosong ${placeLabel[target.slot]}`}`, { act: "serangan dialihkan", ...(target.unit ? { to: [target.unit.card.no] } : {}) });
  if (target.uid !== null) emit(g, { type: "attacked", uid: target.uid, side: other(clash.attacker.side), attacker: clash.attacker });
};

const sayMiss = (g: Game, s: Source, why: string): void =>
  say(g, s.side, "info", `Efek ${short(g, s.card)} nggak jalan: ${why}`, { cards: [s.card.no], act: `efek nggak jalan, ${why}`, miss: true });
const ownPick = (g: Game, side: Side, kind: DecisionKind, source: string | undefined): boolean =>
  hasFreeHand(g.state, side) && source !== undefined && (kind === "target" || kind === "discard");

export function* ask(g: Game, side: Side, kind: DecisionKind, prompt: string, options: Option[], extra: { source?: string; checkpoint?: boolean } = {}): Steps<string> {
  const [only] = options;
  if (!only) throw new Error(`Tidak ada pilihan: ${prompt}`);
  if (options.length === 1 && !extra.checkpoint && !ownPick(g, side, kind, extra.source)) return only.id;
  const picked = yield { side, kind, prompt, options, ...extra };
  if (!options.some((o) => o.id === picked)) throw new Error(`Pilihan ${picked} tidak sah untuk: ${prompt}`);
  return picked;
}

export function* pickUnit(g: Game, s: Source, prompt: string, units: Unit[], hint: (u: Unit) => number): Steps<Unit | null> {
  const legal = units.filter((u) => targetable(g, s, u));
  if (legal.length === 0) {
    sayMiss(g, s, "nggak ada target yang sah");
    return null;
  }
  const options = legal.map((u): Option => ({
    id: `u${u.card.uid}`,
    label: `${unitName(g, u)} di ${placeLabel[u.place]}${u.faceDown ? "" : ` (Lv${level(g, u)}, Power ${power(g, u)}, R${range(g, u)})`}`,
    hint: hint(u),
    uids: [u.card.uid],
  }));
  const id = yield* ask(g, s.side, "target", prompt, options, { source: s.card.no });
  return legal.find((u) => `u${u.card.uid}` === id) ?? null;
}

const originOf = (g: Game, card: Card): Origin => {
  const has = (cards: Card[]): boolean => cards.some((c) => c.uid === card.uid);
  const p = player(g, card.owner);
  return has(p.retreat) ? "RETREAT" : has(p.void) ? "VOID" : has(p.hand) ? "HAND" : has(p.deck) ? "DECK" : "FIELD";
};
export function* pickCard(g: Game, s: { side: Side; card?: Card }, prompt: string, cards: Card[], hint: (c: Card) => number, kind: DecisionKind = "target", skip?: string): Steps<Card | null> {
  if (cards.length === 0) return null;
  const seen = new Set<string>();
  const distinct = cards.filter((c) => {
    const key = `${c.no}:${originOf(g, c)}`;
    return !seen.has(key) && seen.add(key);
  });
  const options = distinct.map((c): Option => {
    const d = def(g, c);
    const twin = distinct.some((other) => other !== c && other.no === c.no);
    return { id: `c${c.uid}`, label: `${short(g, c)}${twin ? ` di ${pileName[originOf(g, c)]}` : ""} (Lv${d.level}, Power ${d.power}, R${d.range})`, hint: hint(c), uids: [c.uid] };
  });
  if (skip) options.push({ id: "cukup", label: skip, hint: -9 });
  const id = yield* ask(g, s.side, kind, prompt, options, s.card ? { source: s.card.no } : {});
  return distinct.find((c) => `c${c.uid}` === id) ?? null;
}

export function* pickFaceDown(g: Game, side: Side, units: Unit[]): Steps<Unit | null> {
  const card = yield* pickCard(g, { side }, "Kartu tertutup mana yang masuk RETREAT?", units.map((u) => u.card), (c) => -def(g, c).power / 1000);
  return units.find((u) => u.card.uid === card?.uid) ?? null;
}

export const placeHint = (g: Game, card: Card, place: Place): number => {
  const d = def(g, card);
  if (place === "BASE") return -5;
  if (place === "FRONT") return 3 + d.power / 2000 - d.range * 0.3;
  if (place === "BACK") return d.range * 0.8 - 0.5;
  return 3 + d.range * 0.5;
};
export function* pickPlace(g: Game, side: Side, card: Card, places: Place[]): Steps<Place> {
  const wingSame = !hasFreeHand(g.state, side) && places.includes("WING_L") && places.includes("WING_R");
  const options = places
    .filter((p) => !(wingSame && p === "WING_R"))
    .map((p): Option => ({ id: p, label: placeLabel[p], hint: placeHint(g, card, p), slot: p }));
  const id = yield* ask(g, side, "place", `Taruh ${short(g, card)} di mana?`, options, { source: card.no });
  return places.find((p) => p === id) ?? "BASE";
}

const stillThere = (g: Game, s: Source): boolean => {
  if (s.zone !== "HAND" && s.zone !== "RETREAT") return true;
  const pile = s.zone === "HAND" ? player(g, s.side).hand : player(g, s.side).retreat;
  return pile.some((c) => c.uid === s.card.uid);
};
function* acting(g: Game, source: Source, steps: Steps): Steps {
  const before = runtime.acting.get(g);
  runtime.acting.set(g, source);
  try {
    yield* steps;
  } finally {
    if (before) runtime.acting.set(g, before);
    else runtime.acting.delete(g);
  }
}

function* resolve(g: Game, item: Pending): Steps {
  const { source, index, event } = item;
  const trigger = scriptOf(source).triggers?.[index];
  if (!trigger || !(trigger.lasting || stillThere(g, source))) return;
  const usedKey = `${source.card.uid}:t${effectKey(source, index)}`;
  if (trigger.once && (g.state.uses[usedKey] ?? 0) > 0) return;
  if (trigger.can && !trigger.can(g, source, event)) {
    if (event.type === "enter" && event.uid === source.card.uid) sayMiss(g, source, trigger.miss?.(g, source) ?? "syaratnya belum kepenuhi");
    return;
  }
  if (trigger.optional) {
    const question = typeof trigger.optional === "string" ? trigger.optional : trigger.optional(g, source, event);
    const answer = yield* ask(g, source.side, "optional", `${short(g, source.card)}: ${question}`, [
      { id: "pakai", label: "Pakai", hint: trigger.hint?.(g, source, event) ?? 1 },
      { id: "lewat", label: "Lewat", hint: 0 },
    ], { source: source.card.no });
    if (answer === "lewat") return;
  }
  if (trigger.once) g.state.uses[usedKey] = 1;
  say(g, source.side, "effect", `Efek ${short(g, source.card)} jalan`, { cards: [source.card.no], act: "efek", lead: true });
  yield* acting(g, source, trigger.run(g, source, event));
}

const foeInEvent = ({ source, index, event }: Pending): number | null =>
  scriptOf(source).triggers?.[index]?.once && "uid" in event && event.side !== source.side ? event.uid : null;
const orderLabel = (g: Game, item: Pending): string => {
  const foe = foeInEvent(item);
  const unit = foe === null ? undefined : findUnit(g, foe);
  return unit ? `${short(g, item.source.card)} ke ${unitName(g, unit)}` : short(g, item.source.card);
};

function* drain(g: Game, group: Pending[]): Steps {
  while (group.length > 0) {
    const turnSide = g.state.active;
    const side = group.some((p) => p.source.side === turnSide) ? turnSide : other(turnSide);
    const mine = group.filter((p) => p.source.side === side);
    const usable = mine.filter((p) => {
      const t = scriptOf(p.source).triggers?.[p.index];
      return t && (t.lasting || stillThere(g, p.source)) && (!t.can || t.can(g, p.source, p.event));
    });
    const names = new Set(usable.map((p) => `${p.source.card.no}:${effectKey(p.source, p.index)}:${foeInEvent(p) ?? ""}`));
    let chosen = usable[0] ?? mine[0];
    if (names.size > 1) {
      const options = usable.map((p, i): Option => ({ id: `t${i}`, label: orderLabel(g, p), hint: 0, uids: [p.source.card.uid] }));
      const id = yield* ask(g, side, "order", "Efek mana yang jalan duluan?", options);
      chosen = usable[Number(id.slice(1))] ?? chosen;
    }
    if (!chosen) return;
    group.splice(group.indexOf(chosen), 1);
    yield* resolve(g, chosen);
    settle(g);
    yield* drain(g, queueOf(g).splice(0));
  }
}
export function* flush(g: Game): Steps {
  settle(g);
  for (let group = queueOf(g).splice(0); group.length > 0; group = queueOf(g).splice(0)) yield* drain(g, group);
}

export type Activation = { source: Source; index: number; key: string; action: Activated };
const usedTimes = (g: Game, s: Source, key: string): number => g.state.uses[`${s.card.uid}:a${key}`] ?? 0;
const bonusTimes = (g: Game, s: Source): number => g.state.uses[`${s.card.uid}:bonus`] ?? 0;
export const addActivation = (g: Game, unit: Pick<Unit, "card">): void => {
  g.state.uses[`${unit.card.uid}:bonus`] = (g.state.uses[`${unit.card.uid}:bonus`] ?? 0) + 1;
};
export const blockTimes = (g: Game, unit: Unit): number => 1 + bonusTimes(g, { side: unit.side, card: unit.card, zone: unit.place, unit, attached: false });
export const activations = (g: Game, side: Side, counterOnly: boolean): Activation[] =>
  [...fieldSources(g, side), ...pileSources(g, side)].flatMap((source) =>
    (scriptOf(source).actions ?? []).flatMap((action, index) => {
      const key = effectKey(source, index);
      if (counterOnly && !action.counter) return [];
      if (!zoneFits(action.zone, source.zone)) return [];
      if (action.times && usedTimes(g, source, key) >= action.times + bonusTimes(g, source)) return [];
      return action.can(g, source) ? [{ source, index, key, action }] : [];
    }),
  );

export function* activate(g: Game, { source, key, action }: Activation): Steps {
  if (action.times) g.state.uses[`${source.card.uid}:a${key}`] = usedTimes(g, source, key) + 1;
  say(g, source.side, "effect", `${short(g, source.card)}: ${action.label}`, { cards: [source.card.no], act: "efek", lead: true });
  yield* acting(g, source, action.run(g, source));
  yield* flush(g);
}

const highCostKey = (side: Side): string => `noHighCost:${side}`;
export const banHighCost = (g: Game, side: Side): void => {
  g.state.memo[highCostKey(side)] = 1;
};
export const payable = (g: Game, side: Side, unit: Unit): boolean => {
  if (unit.faceDown) return true;
  if (hasFlag(unit, "noCost") || (levelSixLocked(g, side) && level(g, unit) === 6)) return false;
  if (g.state.memo[highCostKey(side)] && level(g, unit) >= 5) return false;
  return !everySource(g).some((s) => (scriptOf(s).costLocks ?? []).some((rule) => zoneFits(rule.zone, s.zone) && rule.locks(g, s, unit)));
};
export const callable = (g: Game, card: Card): boolean => !script(card.no).noCall && player(g, card.owner).hand.includes(card);

export const random = (g: Game): number => {
  const { state } = g;
  state.rng = (state.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(state.rng ^ (state.rng >>> 15), 1 | state.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const randomOf = <T>(g: Game, items: readonly T[], count: number): T[] => {
  const pool = [...items];
  const out: T[] = [];
  while (out.length < count && pool.length > 0) out.push(...pool.splice(Math.floor(random(g) * pool.length), 1));
  return out;
};

export const levelSixLocked = (g: Game, side: Side): boolean =>
  fieldSources(g, other(side)).some((s) => !s.attached && scriptOf(s).lockLevelSix);
