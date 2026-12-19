import {
  BASE_LIMIT,
  GOAL,
  SLOTS,
  isBattle,
  isWing,
  other,
  placeLabel,
  type Card,
  type CardDef,
  type DecisionKind,
  type Game,
  type GameEvent,
  type LeaveReason,
  type LogEntry,
  type Modifier,
  type Option,
  type Place,
  type Player,
  type Side,
  type Slot,
  type Stat,
  type Steps,
  type Unit,
} from "./model.js";

export type Zone = "FIELD" | "BATTLE" | "BASE" | "FRONT" | "WING" | "BACK" | "HAND" | "RETREAT" | "VOID";
export type Source = { side: Side; card: Card; zone: Place | "HAND" | "RETREAT" | "VOID"; unit: Unit | null; attached: boolean };
export type AutoMod = { target: Unit; stat: Stat; op: "add" | "set"; value: number };
export type Keyword = "UNIQUE" | "COUNTER" | "BLOCK" | "ONSLAUGHT";

export type AutoEffect = { zone: Zone; mods: (g: Game, s: Source) => AutoMod[] };
export type Trigger = {
  zone: Zone;
  on: GameEvent["type"];
  optional?: string;
  hint?: (g: Game, s: Source, ev: GameEvent) => number;
  once?: boolean;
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
  lockLevelSix?: boolean;
  shieldsHost?: boolean;
};

type Pending = { source: Source; index: number; event: GameEvent };
type Runtime = { scripts: ReadonlyMap<string, Script>; queues: WeakMap<Game, Pending[]> };

const runtime: Runtime = { scripts: new Map(), queues: new WeakMap() };
export const installScripts = (scripts: ReadonlyMap<string, Script>): void => {
  runtime.scripts = scripts;
};
export const hasScript = (no: string): boolean => runtime.scripts.has(no);
export const script = (no: string): Script => {
  const found = runtime.scripts.get(no);
  if (!found) throw new Error(`Efek ${no} belum ditulis`);
  return found;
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

const fieldSources = (g: Game, side: Side): Source[] =>
  player(g, side).units.flatMap((unit) =>
    unit.faceDown
      ? []
      : [
          { side, card: unit.card, zone: unit.place, unit, attached: false },
          ...unit.attached.map((card) => ({ side, card, zone: unit.place, unit, attached: true })),
        ],
  );
const pileSources = (g: Game, side: Side): Source[] => {
  const p = player(g, side);
  const from = (cards: Card[], zone: "HAND" | "RETREAT" | "VOID"): Source[] =>
    cards.map((card) => ({ side, card, zone, unit: null, attached: false }));
  return [...from(p.hand, "HAND"), ...from(p.void, "VOID")];
};

export const keyword = (g: Game, unit: Unit, word: Keyword): boolean => !unit.faceDown && (script(unit.card.no).keywords ?? []).includes(word);

export const shielded = (_g: Game, unit: Unit, by: Side, sourceLevel: number): boolean =>
  by !== unit.side &&
  !unit.faceDown &&
  unit.attached.some((card) => script(card.no).shieldsHost) &&
  unit.attached.length === sourceLevel;

const sourceLevel = (g: Game, s: Source): number =>
  s.unit && !s.attached ? level(g, s.unit) : def(g, s.card).level;

export const targetable = (g: Game, s: Source, unit: Unit): boolean => !shielded(g, unit, s.side, sourceLevel(g, s));

const currentAutos = (g: Game): Map<Unit, Modifier[]> => {
  const found = new Map<Unit, Modifier[]>();
  const sides: Side[] = [0, 1];
  for (const side of sides) {
    for (const s of fieldSources(g, side)) {
      (script(s.card.no).autos ?? []).forEach((auto, index) => {
        if (!zoneFits(auto.zone, s.zone)) return;
        for (const mod of auto.mods(g, s)) {
          if (mod.op === "add" && mod.value === 0) continue;
          if (!targetable(g, s, mod.target)) continue;
          const list = found.get(mod.target) ?? [];
          list.push({ stat: mod.stat, op: mod.op, value: mod.value, by: side, stamp: 0, key: `${s.card.uid}:${index}:${mod.stat}` });
          found.set(mod.target, list);
        }
      });
    }
  }
  return found;
};

const signature = (g: Game): string =>
  g.state.players
    .flatMap((p) => p.units.map((u) => `${u.card.uid}=${u.autos.map((m) => `${m.key}:${m.value}`).join(",")}`))
    .join("|");

const recompute = (g: Game): Unit[] => {
  const weakened = new Set<Unit>();
  for (let pass = 0; pass < 6; pass++) {
    const before = signature(g);
    const autos = currentAutos(g);
    for (const p of g.state.players) {
      for (const unit of p.units) {
        const fresh = (autos.get(unit) ?? []).sort((a, b) => Number(a.key?.startsWith(`${unit.card.uid}:`) ? 0 : 1) - Number(b.key?.startsWith(`${unit.card.uid}:`) ? 0 : 1));
        unit.autos = fresh.map((mod) => {
          const old = unit.autos.find((m) => m.key === mod.key);
          if (old) {
            if (mod.stat === "power" && mod.op === "add" && mod.value < Math.min(0, old.value)) weakened.add(unit);
            return { ...mod, stamp: old.stamp };
          }
          const stamp = ++g.state.stamp;
          if (mod.op === "set") unit.mods = unit.mods.filter((m) => m.stat !== mod.stat);
          if (mod.stat === "power" && mod.op === "add" && mod.value < 0) weakened.add(unit);
          return { ...mod, stamp };
        });
      }
    }
    if (signature(g) === before) break;
  }
  return [...weakened];
};

const triggersFor = (g: Game, s: Source, ev: GameEvent): number[] =>
  (script(s.card.no).triggers ?? []).flatMap((t, index) => {
    if (t.on !== ev.type || !zoneFits(t.zone, s.zone)) return [];
    if (t.once && (g.state.uses[`${s.card.uid}:t${index}`] ?? 0) > 0) return [];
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
    checkDeck(g, side);
  }
  return moved;
};

export const gainPoint = (g: Game, side: Side, count: number): void => {
  player(g, side).points = Math.min(GOAL, player(g, side).points + count);
  say(g, side, "point", `${player(g, side).name} dapat ${count} Rush Point, jadi ${player(g, side).points}`, { act: `+${count} poin, jadi ${player(g, side).points}` });
  if (player(g, side).points >= GOAL) finish(g, side, "9 Rush Point");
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
const dropAttached = (g: Game, unit: Unit): void => {
  unit.attached.forEach((card) => ownerPile(g, card, "retreat").push(card));
  unit.attached = [];
};

export const retreatUnit = (g: Game, unit: Unit, reason: LeaveReason, by: Side): void => {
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
  dropAttached(g, unit);
  if (!hidden) emit(g, { type: "retreated", card: unit.card, side: unit.side, from, reason, by, level: lv });
};

export const pruneUnit = (g: Game, unit: Unit, by: Side): void => {
  say(g, by, "effect", `${unitName(g, unit)} masuk VOID`, { cards: [unit.card.no], act: "→ VOID" });
  detachUnit(g, unit);
  ownerPile(g, unit.card, "void").push(unit.card);
  dropAttached(g, unit);
  emit(g, { type: "void", card: unit.card, side: unit.card.owner, from: "FIELD", by });
};

const take = (cards: Card[], card: Card): void => {
  const index = cards.findIndex((c) => c.uid === card.uid);
  if (index < 0) throw new Error(`Kartu ${card.no} tidak ada di tumpukan`);
  cards.splice(index, 1);
};
export const takeFromHand = (g: Game, card: Card): void => take(player(g, card.owner).hand, card);
export const takeFromRetreat = (g: Game, card: Card): void => take(player(g, card.owner).retreat, card);
export const takeFromVoid = (g: Game, card: Card): void => take(player(g, card.owner).void, card);

export const pruneFromHand = (g: Game, card: Card): void => {
  takeFromHand(g, card);
  player(g, card.owner).void.push(card);
  say(g, card.owner, "effect", `${short(g, card)} dibuang dari tangan ke VOID`, { cards: [card.no], act: "tangan → VOID" });
  emit(g, { type: "void", card, side: card.owner, from: "HAND", by: card.owner });
};
export const discardFromHand = (g: Game, card: Card): void => {
  takeFromHand(g, card);
  player(g, card.owner).retreat.push(card);
  say(g, card.owner, "effect", `${short(g, card)} dibuang dari tangan ke RETREAT`, { cards: [card.no], act: "tangan → RETREAT" });
};
export const pruneFromRetreat = (g: Game, card: Card, by: Side): void => {
  takeFromRetreat(g, card);
  player(g, card.owner).void.push(card);
  say(g, by, "effect", `${short(g, card)} dipindah dari RETREAT ke VOID`, { cards: [card.no], act: "RETREAT → VOID" });
  emit(g, { type: "void", card, side: card.owner, from: "RETREAT", by });
};

const namesOnField = (g: Game, side: Side, except: Card[]): string[] =>
  player(g, side).units.flatMap((u) =>
    u.faceDown ? [] : [u.card, ...u.attached].filter((c) => !except.some((e) => e.uid === c.uid)).map((c) => def(g, c).name),
  );
export const uniqueAllows = (g: Game, side: Side, card: Card, leaving: Card[] = []): boolean =>
  !(script(card.no).keywords ?? []).includes("UNIQUE") || !namesOnField(g, side, leaving).includes(def(g, card).name);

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
});

export const putUnit = (g: Game, side: Side, card: Card, place: Place, byCall: boolean): Unit => {
  const unit = makeUnit(g, side, card, place, false);
  player(g, side).units.push(unit);
  say(g, side, "play", `${short(g, card)} ${byCall ? "dipanggil" : "ditaruh"} ke ${placeLabel[place]}`, { cards: [card.no], act: `masuk ${placeLabel[place]}`, lead: byCall });
  emit(g, { type: "enter", uid: card.uid, side, place, byCall, attached: false });
  return unit;
};
export const setFaceDown = (g: Game, side: Side, card: Card, quiet = false): void => {
  player(g, side).units.push(makeUnit(g, side, card, "BASE", true));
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
export const coverUnit = (g: Game, unit: Unit): void => {
  say(g, unit.side, "effect", `${unitName(g, unit)} dibalik jadi tertutup`, { cards: [unit.card.no], act: "jadi tertutup" });
  forget(g, unit.card.uid);
  dropAttached(g, unit);
  Object.assign(unit, { faceDown: true, mods: [], autos: [], attacks: 0, extraAttacks: 0 });
};
export const relocate = (g: Game, unit: Unit, place: Place): void => {
  say(g, unit.side, "effect", `${unitName(g, unit)} pindah ke ${placeLabel[place]}`, { cards: [unit.card.no], act: `pindah ke ${placeLabel[place]}` });
  unit.place = place;
};
export const attach = (g: Game, card: Card, host: Unit): void => {
  host.attached.push(card);
  say(g, card.owner, "effect", `${short(g, card)} dipasang ke ${unitName(g, host)}`, { cards: [card.no], act: "dipasang ke", to: [host.card.no] });
  emit(g, { type: "enter", uid: card.uid, side: host.side, place: host.place, byCall: false, attached: true });
};
export const swapFromHand = (g: Game, side: Side, card: Card, unit: Unit, old: Card): void => {
  takeFromHand(g, card);
  forget(g, old.uid);
  ownerPile(g, old, "hand").push(old);
  const under = unit.card.uid !== old.uid;
  if (under) unit.attached = unit.attached.map((c) => (c.uid === old.uid ? card : c));
  else Object.assign(unit, { card, placedTurn: g.state.turn });
  say(g, side, "effect", `${short(g, card)} tukar tempat dengan ${short(g, old)}`, { cards: [card.no], act: "gantiin", to: [old.no] });
  emit(g, { type: "enter", uid: card.uid, side, place: unit.place, byCall: false, attached: under });
};

export const addMod = (g: Game, unit: Unit, which: Stat, value: number, by: Side, op: "add" | "set" = "add"): void => {
  if (op === "add" && value === 0) return;
  if (op === "set") unit.mods = unit.mods.filter((m) => m.stat !== which);
  unit.mods.push({ stat: which, op, value, by, stamp: ++g.state.stamp });
  const label = { power: "Power", range: "R", level: "Lv" }[which];
  const change = `${label} ${op === "set" ? "jadi " : value > 0 ? "+" : ""}${value}`;
  say(g, by, "effect", `${unitName(g, unit)} ${change} giliran ini`, { cards: [unit.card.no], act: change });
  if (which === "power" && op === "add" && value < 0) emit(g, { type: "powerMinus", uid: unit.card.uid, side: unit.side, place: unit.place });
};

export const settle = (g: Game): void => {
  for (let guard = 0; guard < 20; guard++) {
    for (const unit of recompute(g)) emit(g, { type: "powerMinus", uid: unit.card.uid, side: unit.side, place: unit.place });
    const doomed = g.state.players.flatMap((p) => p.units).filter((u) => !u.faceDown && power(g, u) <= 0);
    if (doomed.length === 0) return;
    for (const unit of doomed) {
      const enemyCut = [...unit.mods, ...unit.autos].some((m) => m.stat === "power" && m.value < 0 && m.by !== unit.side);
      retreatUnit(g, unit, "effect", enemyCut ? other(unit.side) : unit.side);
    }
  }
};

const sayMiss = (g: Game, s: Source, why: string): void =>
  say(g, s.side, "info", `Efek ${short(g, s.card)} nggak jalan: ${why}`, { cards: [s.card.no], act: `efek nggak jalan, ${why}`, miss: true });
const ownPick = (g: Game, side: Side, kind: DecisionKind, source: string | undefined): boolean =>
  g.state.freeHand === side && source !== undefined && (kind === "target" || kind === "discard");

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

export function* pickCard(g: Game, s: { side: Side; card?: Card }, prompt: string, cards: Card[], hint: (c: Card) => number, kind: DecisionKind = "target", skip?: string): Steps<Card | null> {
  if (cards.length === 0) return null;
  const seen = new Set<string>();
  const distinct = cards.filter((c) => !seen.has(c.no) && seen.add(c.no));
  const options = distinct.map((c): Option => {
    const d = def(g, c);
    return { id: `c${c.uid}`, label: `${short(g, c)} (Lv${d.level}, Power ${d.power}, R${d.range})`, hint: hint(c), uids: [c.uid] };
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
  const wingSame = g.state.freeHand !== side && places.includes("WING_L") && places.includes("WING_R");
  const options = places
    .filter((p) => !(wingSame && p === "WING_R"))
    .map((p): Option => ({ id: p, label: placeLabel[p], hint: placeHint(g, card, p), slot: p }));
  const id = yield* ask(g, side, "place", `Taruh ${short(g, card)} di mana?`, options, { source: card.no });
  return places.find((p) => p === id) ?? "BASE";
}

const stillThere = (g: Game, s: Source): boolean =>
  s.zone !== "HAND" || player(g, s.side).hand.some((c) => c.uid === s.card.uid);

function* resolve(g: Game, item: Pending): Steps {
  const { source, index, event } = item;
  const trigger = script(source.card.no).triggers?.[index];
  if (!trigger || !stillThere(g, source)) return;
  const usedKey = `${source.card.uid}:t${index}`;
  if (trigger.once && (g.state.uses[usedKey] ?? 0) > 0) return;
  if (trigger.can && !trigger.can(g, source, event)) {
    if (trigger.on === "enter") sayMiss(g, source, trigger.miss?.(g, source) ?? "syaratnya belum kepenuhi");
    return;
  }
  if (trigger.optional) {
    const answer = yield* ask(g, source.side, "optional", `${short(g, source.card)}: ${trigger.optional}`, [
      { id: "pakai", label: "Pakai", hint: trigger.hint?.(g, source, event) ?? 1 },
      { id: "lewat", label: "Lewat", hint: 0 },
    ], { source: source.card.no });
    if (answer === "lewat") return;
  }
  if (trigger.once) g.state.uses[usedKey] = 1;
  say(g, source.side, "effect", `Efek ${short(g, source.card)} jalan`, { cards: [source.card.no], act: "efek", lead: true });
  yield* trigger.run(g, source, event);
}

export function* flush(g: Game): Steps {
  const queue = queueOf(g);
  settle(g);
  while (queue.length > 0) {
    const turnSide = g.state.active;
    const side = queue.some((p) => p.source.side === turnSide) ? turnSide : other(turnSide);
    const mine = queue.filter((p) => p.source.side === side);
    const usable = mine.filter((p) => {
      const t = script(p.source.card.no).triggers?.[p.index];
      return t && stillThere(g, p.source) && (!t.can || t.can(g, p.source, p.event));
    });
    const names = new Set(usable.map((p) => `${p.source.card.no}:${p.index}`));
    let chosen = usable[0] ?? mine[0];
    if (names.size > 1) {
      const options = usable.map((p, i): Option => ({ id: `t${i}`, label: short(g, p.source.card), hint: 0, uids: [p.source.card.uid] }));
      const id = yield* ask(g, side, "order", "Efek mana yang jalan duluan?", options);
      chosen = usable[Number(id.slice(1))] ?? chosen;
    }
    if (!chosen) return;
    queue.splice(queue.indexOf(chosen), 1);
    yield* resolve(g, chosen);
    settle(g);
  }
}

export const activations = (g: Game, side: Side, counterOnly: boolean): { source: Source; index: number; action: Activated }[] =>
  [...fieldSources(g, side), ...pileSources(g, side)].flatMap((source) =>
    (script(source.card.no).actions ?? []).flatMap((action, index) => {
      if (counterOnly && !action.counter) return [];
      if (!zoneFits(action.zone, source.zone)) return [];
      if (action.times && (g.state.uses[`${source.card.uid}:a${index}`] ?? 0) >= action.times) return [];
      return action.can(g, source) ? [{ source, index, action }] : [];
    }),
  );

export function* activate(g: Game, source: Source, index: number): Steps {
  const action = script(source.card.no).actions?.[index];
  if (!action) throw new Error(`Efek ${source.card.no}#${index} tidak ada`);
  const key = `${source.card.uid}:a${index}`;
  if (action.times) g.state.uses[key] = (g.state.uses[key] ?? 0) + 1;
  say(g, source.side, "effect", `${short(g, source.card)}: ${action.label}`, { cards: [source.card.no], act: "efek", lead: true });
  yield* action.run(g, source);
  yield* flush(g);
}

export const levelSixLocked = (g: Game, side: Side): boolean =>
  fieldSources(g, other(side)).some((s) => !s.attached && script(s.card.no).lockLevelSix);
