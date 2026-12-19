import {
  GAME_OVER,
  activate,
  activations,
  ask,
  at,
  base,
  battle,
  blockTimes,
  callable,
  def,
  discardFromHand,
  draw,
  emit,
  findUnit,
  finish,
  flush,
  freePlaces,
  freeSlots,
  gainPoint,
  handKeyword,
  handLevel,
  hasFlag,
  keyword,
  level,
  noteAttack,
  payable,
  pickFaceDown,
  pickPlace,
  player,
  power,
  putUnit,
  random,
  range,
  reachable,
  relocate,
  retreatUnit,
  say,
  setClash,
  setFaceDown,
  short,
  takeFromHand,
  uniqueAllows,
  unitName,
  type Clash,
  type Target,
} from "./engine.js";
import {
  BASE_LIMIT,
  HAND_LIMIT,
  SLOTS,
  TURN_CAP,
  depth,
  distance,
  hasFreeHand,
  isBattle,
  isWing,
  other,
  placeLabel,
  type Card,
  type Game,
  type Option,
  type Place,
  type Side,
  type Slot,
  type Steps,
  type LogEntry,
  type Unit,
} from "./model.js";

export const shuffle = (g: Game, cards: Card[]): void => {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random(g) * (i + 1));
    const a = cards[i];
    const b = cards[j];
    if (a && b) [cards[i], cards[j]] = [b, a];
  }
};

type Payment = { units: Unit[]; id: string; cost: number };
const worth = (g: Game, u: Unit): number =>
  u.faceDown ? 0.3 : power(g, u) / 1000 + range(g, u) * 0.4 + (u.place === "BASE" ? 0 : u.place === "BACK" ? 1.5 : 2.5) + u.attached.length * 2;

export const payments = (g: Game, side: Side, card: Card, need: number): Payment[] => {
  const open = player(g, side).units.filter((u) => !u.faceDown && level(g, u) > 0 && payable(g, side, u));
  const hidden = base(g, side).filter((u) => u.faceDown);
  const found: Payment[] = [];
  const walk = (index: number, left: number, chosen: Unit[]): void => {
    if (left <= hidden.length) {
      const units = [...chosen, ...hidden.slice(0, left)];
      const leaving = units.flatMap((u) => [u.card, ...u.attached]);
      if (uniqueAllows(g, side, card, leaving)) {
        found.push({ units, id: `s${units.map((u) => u.card.uid).join("-")}`, cost: units.reduce((sum, u) => sum + worth(g, u), 0) });
      }
    }
    for (let i = index; i < open.length; i++) {
      const unit = open[i];
      if (unit && level(g, unit) <= left) walk(i + 1, left - level(g, unit), [...chosen, unit]);
    }
  };
  walk(0, need, []);
  return found.sort((a, b) => a.cost - b.cost).slice(0, 60);
};

const canCall = (g: Game, side: Side, card: Card): boolean => {
  if (!callable(g, card)) return false;
  const lv = handLevel(g, card);
  if (lv <= 3) return freePlaces(g, side).length > 0 && uniqueAllows(g, side, card);
  return payments(g, side, card, lv).length > 0;
};

function* pickHidden(g: Game, side: Side, count: number): Steps<Unit[]> {
  const chosen: Unit[] = [];
  for (let i = 0; i < count; i++) {
    const left = base(g, side).filter((u) => u.faceDown && !chosen.includes(u));
    const unit = yield* pickFaceDown(g, side, left);
    if (unit) chosen.push(unit);
  }
  return chosen;
}

function* call(g: Game, side: Side, card: Card): Steps {
  const lv = handLevel(g, card);
  let cost = 0;
  g.state.callsBy[side] += 1;
  if (lv > 3) {
    const choices = payments(g, side, card, lv);
    const options = choices.map((p): Option => {
      const hidden = p.units.filter((u) => u.faceDown).length;
      const open = p.units.filter((u) => !u.faceDown).map((u) => `${unitName(g, u)} Lv${level(g, u)} di ${placeLabel[u.place]}`);
      return { id: p.id, label: [...open, ...(hidden ? [`${hidden} kartu tertutup`] : [])].join(" + "), hint: -p.cost, uids: p.units.map((u) => u.card.uid) };
    });
    const id = yield* ask(g, side, "sacrifice", `Korbankan apa buat manggil ${short(g, card)} (butuh Lv${lv})?`, options, { source: card.no });
    const paid = choices.find((p) => p.id === id)?.units ?? [];
    const open = paid.filter((u) => !u.faceDown);
    const hidden = yield* pickHidden(g, side, paid.length - open.length);
    cost = open.length + hidden.length;
    for (const unit of [...open, ...hidden]) retreatUnit(g, unit, "rule", side);
  }
  const place = yield* pickPlace(g, side, card, freePlaces(g, side));
  takeFromHand(g, card);
  putUnit(g, side, card, place, true, { from: "HAND", paid: cost });
  yield* flush(g);
}

const distinctHand = (g: Game, side: Side): Card[] => {
  const seen = new Set<string>();
  return player(g, side).hand.filter((c) => !seen.has(c.no) && seen.add(c.no));
};
const spareValue = (g: Game, card: Card): number => {
  const d = def(g, card);
  return d.power / 1000 + d.range * 0.4 - (d.level > 3 ? d.level * 0.7 : 0);
};
const callHint = (g: Game, side: Side, card: Card): number => {
  const d = def(g, card);
  const open = freeSlots(g, side);
  const urgent = open.some((s) => s !== "BACK");
  const lv = handLevel(g, card);
  if (lv <= 3) return open.length ? (urgent ? 50 : 22) + d.power / 1000 + d.range : 4;
  const cheapest = payments(g, side, card, lv)[0];
  return cheapest ? 8 + d.power / 400 + d.range * 1.5 - cheapest.cost * 2 - (urgent ? 4 : 0) : -50;
};
const moveHint = (g: Game, u: Unit, to: Place): number => {
  if (to === "BASE") return -8;
  return 20 + power(g, u) / 1000 + (to === "BACK" ? -6 : 0);
};

const actionOptions = (g: Game, side: Side): Option[] => {
  const { state } = g;
  const limit = state.turn === 1 ? 1 : 3;
  const hand = distinctHand(g, side);
  const places = freePlaces(g, side);
  const options: Option[] = [];
  if (!state.based && base(g, side).length < BASE_LIMIT) {
    for (const c of hand) options.push({ id: `tutup:${c.uid}`, label: `Taruh ${short(g, c)} tertutup di BASE, lalu ambil 1 kartu`, hint: 60 - spareValue(g, c) * 2, uids: [c.uid] });
  }
  if (state.calls < limit) {
    for (const c of hand) {
      if (canCall(g, side, c)) options.push({ id: `panggil:${c.uid}`, label: `Panggil ${short(g, c)} (Lv${handLevel(g, c)}, Power ${def(g, c).power}, R${def(g, c).range})`, hint: callHint(g, side, c), uids: [c.uid] });
    }
  }
  for (const { source, key, action } of activations(g, side, false)) {
    options.push({ id: `efek:${source.card.uid}:${key}`, label: `Efek ${short(g, source.card)}: ${action.label}`, hint: action.hint?.(g, source) ?? 15, uids: [source.card.uid] });
  }
  for (const u of player(g, side).units) {
    if (u.faceDown || u.placedTurn === state.turn || u.movedTurn === state.turn || hasFlag(u, "noMove")) continue;
    const targets = u.place === "BASE" ? places.filter((p): p is Place => p !== "BASE") : places.filter((p) => p === "BASE");
    for (const to of targets) {
      if (!hasFreeHand(state, side) && to === "WING_R" && targets.includes("WING_L")) continue;
      options.push({ id: `pindah:${u.card.uid}:${to}`, label: `Pindahkan ${unitName(g, u)} dari ${placeLabel[u.place]} ke ${placeLabel[to]}`, hint: moveHint(g, u, to), uids: [u.card.uid], slot: to });
    }
  }
  options.push({ id: "selesai", label: state.turn === 1 || state.skipBattle ? "Selesai" : "Selesai, lanjut nyerang", hint: 1 });
  return options;
};

function* actionPhase(g: Game, side: Side): Steps {
  for (;;) {
    const options = actionOptions(g, side);
    const picked = yield* ask(g, side, "action", "Mau ngapain?", options, { checkpoint: true });
    const [verb, first, second] = picked.split(":");
    if (verb === "selesai") return;
    const uid = Number(first);
    const card = player(g, side).hand.find((c) => c.uid === uid);
    if (verb === "tutup" && card) {
      takeFromHand(g, card);
      setFaceDown(g, side, card);
      g.state.based = true;
      draw(g, side, 1);
      yield* flush(g);
    } else if (verb === "panggil" && card) {
      g.state.calls += 1;
      yield* call(g, side, card);
    } else if (verb === "pindah") {
      const unit = findUnit(g, uid);
      const to = ([...SLOTS, "BASE"] as Place[]).find((p) => p === second);
      if (unit && to) {
        unit.movedTurn = g.state.turn;
        relocate(g, unit, to);
        yield* flush(g);
      }
    } else if (verb === "efek") {
      const found = activations(g, side, false).find((a) => a.source.card.uid === uid && a.key === second);
      if (found) yield* activate(g, found);
    }
  }
}

type Layout = Map<Unit, Slot>;
export const layoutScore = (g: Game, side: Side, layout: Layout): number => {
  const enemy = new Map<Slot, number | null>(SLOTS.map((s) => [s, null]));
  for (const u of battle(g, other(side))) if (isBattle(u.place)) enemy.set(u.place, power(g, u));
  const order = [...layout].sort((a, b) => depth(a[1]) - depth(b[1]));
  const offense = order.reduce((sum, [unit, slot]) => {
    const reach = SLOTS.filter((s) => distance(slot, s) <= range(g, unit));
    if (reach.length === 0) return sum;
    if (reach.some((s) => enemy.get(s) === null)) return sum + 4;
    const beat = reach.filter((s) => (enemy.get(s) ?? Infinity) < power(g, unit)).sort((a, b) => (enemy.get(b) ?? 0) - (enemy.get(a) ?? 0))[0];
    if (!beat) return sum;
    enemy.set(beat, null);
    return sum + 1.5;
  }, 0);
  const held = new Set(layout.values());
  const guard = (held.has("FRONT") ? 1.5 : 0) + (held.has("WING_L") ? 1 : 0) + (held.has("WING_R") ? 1 : 0) + (held.has("BACK") ? 0.3 : 0);
  const front = order.find(([, slot]) => slot === "FRONT");
  return offense + guard + (front ? power(g, front[0]) / 10000 : 0);
};

const layouts = (units: Unit[], mirrored: boolean): Layout[] => {
  const out: Layout[] = [];
  const walk = (index: number, used: Slot[], layout: [Unit, Slot][]): void => {
    const unit = units[index];
    if (!unit) {
      const left = layout.find(([, s]) => s === "WING_L")?.[0].card.uid;
      const right = layout.find(([, s]) => s === "WING_R")?.[0].card.uid;
      if (!mirrored && right !== undefined && (left === undefined || left > right)) return;
      out.push(new Map(layout));
      return;
    }
    for (const slot of SLOTS) if (!used.includes(slot)) walk(index + 1, [...used, slot], [...layout, [unit, slot]]);
  };
  walk(0, [], []);
  return out;
};
const layoutId = (layout: Layout): string => `atur:${SLOTS.map((s) => [...layout].find(([, x]) => x === s)?.[0].card.uid ?? "-").join(":")}`;

function* arrange(g: Game, side: Side): Steps {
  const units = battle(g, side);
  if (units.length === 0) return;
  const label = (layout: Layout): string => {
    const held = (s: Slot): string => {
      const unit = [...layout].find(([, x]) => x === s)?.[0];
      return unit ? unitName(g, unit) : "kosong";
    };
    return `FRONT ${held("FRONT")} | WING ${held("WING_L")}, ${held("WING_R")} | BACK ${held("BACK")}`;
  };
  const choices = layouts(units, hasFreeHand(g.state, side));
  const keep: Option = { id: "tetap", label: "Posisi tetap", hint: layoutScore(g, side, new Map(units.map((u) => [u, u.place as Slot]))) + 0.01 };
  const options = [keep, ...choices.map((l): Option => ({ id: layoutId(l), label: label(l), hint: layoutScore(g, side, l) }))];
  const id = yield* ask(g, side, "arrange", "Atur ulang posisi sebelum nyerang?", options, { checkpoint: true });
  const chosen = choices.find((l) => layoutId(l) === id);
  if (chosen) {
    for (const [unit, slot] of chosen) unit.place = slot;
    say(g, side, "play", `${player(g, side).name} atur posisi: ${label(chosen)}`, { act: "atur ulang posisi", lead: true });
  }
  yield* flush(g);
}

const attackHint = (g: Game, attacker: Unit, target: Target): number => {
  const foe = target.uid === null ? undefined : findUnit(g, target.uid);
  if (!foe) return 10;
  const gap = power(g, attacker) - power(g, foe);
  if (gap > 0) return 4 + power(g, foe) / 1000;
  return gap === 0 ? power(g, foe) / 4000 - 0.5 : -4;
};
const targetLabel = (g: Game, target: Target): string => {
  const foe = target.uid === null ? undefined : findUnit(g, target.uid);
  if (target.air) return `${placeLabel[target.slot]} lewat udara, dapat poin`;
  return foe ? `${unitName(g, foe)} di ${placeLabel[target.slot]} (Power ${power(g, foe)})` : `slot kosong ${placeLabel[target.slot]}`;
};

const sameTarget = (a: Target, b: Target): boolean => (a.unit ? a.unit === b.unit : b.uid === null && a.slot === b.slot);
const valid = (g: Game, attacker: Unit, target: Target): Target | null => reachable(g, attacker).find((t) => sameTarget(target, t)) ?? null;
const targetId = (t: Target): string => (t.air ? `${t.slot}:air` : t.slot);

const losing = (g: Game, side: Side, attacker: Unit, target: Target): boolean => {
  if (attacker.side === side) return false;
  const foe = target.uid === null ? undefined : findUnit(g, target.uid);
  return !foe || power(g, attacker) >= power(g, foe);
};

const landing = (g: Game, { attacker, target }: Clash): boolean => {
  const foe = target.uid === null ? undefined : findUnit(g, target.uid);
  return !foe || power(g, attacker) > power(g, foe);
};
const counterPrompt = (g: Game, side: Side, clash: Clash | null): string => {
  if (!clash) return "Counter Phase: mau pakai COUNTER?";
  const attacker = `${unitName(g, clash.attacker)} (Power ${power(g, clash.attacker)})`;
  return clash.attacker.side === side
    ? `Lawan ${clash.answered ? "udah bales" : "nggak bales"}. Mau bantu ${attacker} nyerang ${targetLabel(g, clash.target)}?`
    : `${attacker} nyerang ${targetLabel(g, clash.target)}. Balas?`;
};
function* counterAction(g: Game, side: Side, clash: Clash | null): Steps<"lewat" | "aksi"> {
  if (clash && clash.attacker.side === side && hasFreeHand(g.state, side) && !clash.answered && landing(g, clash)) return "lewat";
  const danger = clash ? losing(g, side, clash.attacker, clash.target) : false;
  const openFront = freeSlots(g, side).some((s) => s !== "BACK");
  const options: Option[] = [];
  if (!g.state.counterCalled[side]) {
    for (const card of distinctHand(g, side)) {
      if (handKeyword(g, card, "COUNTER") && canCall(g, side, card)) {
        const useful = clash ? danger && clash.target.uid === null : side !== g.state.active && openFront;
        options.push({ id: `counter:${card.uid}`, label: `COUNTER: panggil ${short(g, card)}`, hint: useful ? 3 : -2, uids: [card.uid] });
      }
    }
  }
  for (const { source, key, action } of activations(g, side, true)) {
    options.push({ id: `efek:${source.card.uid}:${key}`, label: `Efek ${short(g, source.card)}: ${action.label}`, hint: danger || side !== g.state.active ? (action.hint?.(g, source) ?? 2) : 0.2, uids: [source.card.uid] });
  }
  if (clash && clash.attacker.side !== side) {
    for (const unit of battle(g, side)) {
      const used = g.state.uses[`${unit.card.uid}:block`] ?? 0;
      if (!keyword(g, unit, "BLOCK") || used >= blockTimes(g, unit) || unit.card.uid === clash.target.uid || !isBattle(unit.place)) continue;
      if (!reachable(g, clash.attacker).some((t) => t.unit === unit)) continue;
      options.push({ id: `block:${unit.card.uid}`, label: `BLOCK pakai ${unitName(g, unit)} (Power ${power(g, unit)})`, hint: danger && power(g, unit) > power(g, clash.attacker) ? 5 : danger && clash.target.uid === null ? 2 : -1, uids: [unit.card.uid] });
    }
  }
  if (options.length === 0) return "lewat";
  const picked = yield* ask(g, side, "counter", counterPrompt(g, side, clash), [{ id: "lewat", label: "Lewat", hint: 0.5 }, ...options]);
  if (picked === "lewat") return "lewat";
  const [verb, first, second] = picked.split(":");
  const uid = Number(first);
  if (verb === "counter") {
    const card = player(g, side).hand.find((c) => c.uid === uid);
    if (card) {
      g.state.counterCalled[side] = true;
      say(g, side, "play", `COUNTER! ${short(g, card)} dipanggil`, { cards: [card.no], act: "COUNTER!", lead: true });
      yield* call(g, side, card);
    }
  } else if (verb === "block" && clash) {
    const unit = findUnit(g, uid);
    if (unit && isBattle(unit.place)) {
      g.state.uses[`${uid}:block`] = (g.state.uses[`${uid}:block`] ?? 0) + 1;
      clash.target = { slot: unit.place, uid, unit };
      noteAttack(g, clash.attacker, clash.target);
      say(g, side, "play", `BLOCK! Serangan dialihkan ke ${unitName(g, unit)}`, { cards: [unit.card.no], act: "BLOCK!", lead: true });
      emit(g, { type: "attacked", uid, side, attacker: clash.attacker });
      yield* flush(g);
    }
  } else {
    const found = activations(g, side, true).find((a) => a.source.card.uid === uid && a.key === second);
    if (found) yield* activate(g, found);
  }
  return "aksi";
}

const aim = (act: string, target: Target): Partial<LogEntry> =>
  target.unit ? { act, to: [target.unit.card.no] } : { act: `${act} ${placeLabel[target.slot]} kosong` };

function* retarget(g: Game, attacker: Unit): Steps<Target | null> {
  if (findUnit(g, attacker.card.uid) !== attacker) return null;
  const targets = reachable(g, attacker);
  if (targets.length === 0) {
    say(g, attacker.side, "fight", `${unitName(g, attacker)} nggak punya target lagi, serangan batal`, { cards: [attacker.card.no], act: "serangan batal" });
    return null;
  }
  const options = targets.map((t): Option => ({ id: `target:${targetId(t)}`, label: targetLabel(g, t), hint: attackHint(g, attacker, t), slot: t.slot }));
  const id = yield* ask(g, attacker.side, "target", `${unitName(g, attacker)} harus pilih target baru`, options, { source: attacker.card.no });
  const target = targets.find((t) => `target:${targetId(t)}` === id) ?? null;
  if (target) {
    noteAttack(g, attacker, target);
    say(g, attacker.side, "fight", `Target ganti ke ${targetLabel(g, target)}`, aim("ganti target ke", target));
    if (target.uid !== null) emit(g, { type: "attacked", uid: target.uid, side: other(attacker.side), attacker });
    yield* flush(g);
  }
  return target;
}

const strike = (g: Game, attacker: Unit, slot: Slot): void => {
  gainPoint(g, attacker.side, keyword(g, attacker, "ONSLAUGHT") ? 2 : 1);
  emit(g, { type: "weakness", uid: attacker.card.uid, side: attacker.side, slot });
};

function* clashSteps(g: Game, attacker: Unit, first: Target): Steps {
  const clash: Clash = { attacker, target: first, answered: false };
  setClash(g, clash);
  try {
    yield* fight(g, clash);
  } finally {
    setClash(g, null);
  }
}

function* fight(g: Game, clash: Clash): Steps {
  const { attacker, target: first } = clash;
  const side = attacker.side;
  const foeSide = other(side);
  say(g, side, "fight", `${unitName(g, attacker)} (Power ${power(g, attacker)}) nyerang ${targetLabel(g, first)}`, { cards: [attacker.card.no], ...aim("nyerang", first), lead: true });
  noteAttack(g, attacker, first);
  emit(g, { type: "attack", uid: attacker.card.uid, side, target: first.slot, unit: attacker });
  if (first.uid !== null) emit(g, { type: "attacked", uid: first.uid, side: foeSide, attacker });
  yield* flush(g);

  let moved = false;
  const refresh = function* (): Steps<boolean> {
    for (;;) {
      if (findUnit(g, attacker.card.uid) !== attacker) return false;
      const still = valid(g, attacker, clash.target);
      if (still) {
        clash.target = still;
        return true;
      }
      const next = yield* retarget(g, attacker);
      if (!next) return false;
      clash.target = next;
      moved = true;
    }
  };

  if (!(yield* refresh())) return;
  moved = false;
  for (let passes = hasFlag(attacker, "noCounterStep") ? 2 : 0, turn = foeSide; passes < 2; turn = other(turn)) {
    const passed = (yield* counterAction(g, turn, clash)) === "lewat";
    passes = passed ? passes + 1 : 0;
    clash.answered ||= !passed && turn === foeSide;
    if (!(yield* refresh())) return;
    if (moved) {
      moved = false;
      passes = 0;
      turn = side;
    }
  }

  const foe = clash.target.unit;
  if (!foe) {
    strike(g, attacker, clash.target.slot);
  } else {
    const mine = power(g, attacker);
    const theirs = power(g, foe);
    say(g, side, "fight", `${unitName(g, attacker)} ${mine} lawan ${unitName(g, foe)} ${theirs}: ${mine > theirs ? "penyerang menang" : mine < theirs ? "yang diserang menang" : "dua-duanya kalah"}`, {
      cards: [attacker.card.no],
      act: `${mine} lawan ${theirs}`,
      to: [foe.card.no],
      lead: true,
    });
    const [ours, hers] = [attacker.card.uid, foe.card.uid];
    if (mine > theirs) emit(g, { type: "won", uid: ours, side, loser: hers, attacking: true });
    if (theirs > mine) emit(g, { type: "won", uid: hers, side: foeSide, loser: ours, attacking: false });
    if (mine === theirs) {
      const [safe, safeFoe] = [hasFlag(attacker, "bothLoseSafe"), hasFlag(foe, "bothLoseSafe")];
      if (!safe) retreatUnit(g, attacker, "fight", foeSide);
      if (!safeFoe) retreatUnit(g, foe, "fight", side);
      emit(g, { type: "bothLose", uid: ours, card: attacker.card, side, foe: hers });
      emit(g, { type: "bothLose", uid: hers, card: foe.card, side: foeSide, foe: ours });
    } else if (mine > theirs) {
      const slot = clash.target.slot;
      retreatUnit(g, foe, "fight", side, ours);
      if (keyword(g, attacker, "ASSAULT")) strike(g, attacker, slot);
    } else {
      retreatUnit(g, attacker, "fight", foeSide, hers);
    }
  }
  yield* flush(g);
}

const stageHolds = (stage: 0 | 1 | 2, place: Place): boolean => (stage === 0 ? place === "FRONT" : stage === 1 ? isWing(place) : place === "BACK");

const attackLimit = (g: Game, u: Unit): number => 1 + u.extraAttacks + (keyword(g, u, "DOUBLE ATTACK") ? 1 : 0);
function* attackPhase(g: Game, side: Side): Steps {
  while (g.state.phase === "attack") {
    const ready = battle(g, side).filter((u) => stageHolds(g.state.stage, u.place) && u.attacks < attackLimit(g, u) && reachable(g, u, u.attacks + 1).length > 0);
    const options = ready.flatMap((u) =>
      reachable(g, u, u.attacks + 1).map((t): Option => ({ id: `serang:${u.card.uid}:${targetId(t)}`, label: `${unitName(g, u)} (Power ${power(g, u)}) nyerang ${targetLabel(g, t)}`, hint: attackHint(g, u, t), uids: [u.card.uid], slot: t.slot })),
    );
    const stageName = ["FRONT", "WING", "BACK"][g.state.stage] ?? "";
    const id = options.length
      ? yield* ask(g, side, "attack", `Giliran ${stageName} nyerang`, [...options, { id: "tahan", label: `${stageName} nggak nyerang`, hint: -0.2 }], { checkpoint: true })
      : "tahan";
    if (id === "tahan") {
      if (g.state.stage === 2) return;
      g.state.stage = g.state.stage === 0 ? 1 : 2;
      continue;
    }
    const [, uid, ...aimed] = id.split(":");
    const attacker = ready.find((u) => u.card.uid === Number(uid));
    const target = attacker && reachable(g, attacker, attacker.attacks + 1).find((t) => targetId(t) === aimed.join(":"));
    if (!attacker || !target) throw new Error(`Serangan ${id} tidak sah`);
    attacker.attacks += 1;
    yield* clashSteps(g, attacker, target);
  }
}

function* counterPhase(g: Game, side: Side): Steps {
  for (let passes = 0, turn = other(side); passes < 2; turn = other(turn)) {
    passes = (yield* counterAction(g, turn, null)) === "lewat" ? passes + 1 : 0;
  }
}

const expireTurnEffects = (g: Game): void => {
  for (const p of g.state.players) {
    for (const u of p.units) Object.assign(u, { mods: [], flags: u.flags.filter((f) => f.until > g.state.turn) });
  }
};
function* endPhase(g: Game, side: Side): Steps {
  emit(g, { type: "turnEnd", side });
  yield* flush(g);
  expireTurnEffects(g);
  yield* flush(g);
  while (player(g, side).hand.length > HAND_LIMIT) {
    const hand = distinctHand(g, side);
    const options = hand.map((c): Option => ({ id: `c${c.uid}`, label: short(g, c), hint: -spareValue(g, c), uids: [c.uid] }));
    const id = yield* ask(g, side, "discard", "Tangan lebih dari 9, buang satu", options);
    const card = hand.find((c) => `c${c.uid}` === id);
    if (card) discardFromHand(g, card, false);
  }
  yield* flush(g);
  expireTurnEffects(g);
}

function* setup(g: Game): Steps {
  const { state } = g;
  for (const p of state.players) shuffle(g, p.deck);
  for (const side of [state.first, other(state.first)]) {
    player(g, side).hand.push(...player(g, side).deck.splice(0, 6));
  }
  for (const side of [state.first, other(state.first)]) {
    const back: Card[] = [];
    for (;;) {
      const keep = player(g, side).hand.filter((c) => !back.includes(c));
      const low = keep.filter((c) => def(g, c).level <= 3).length;
      const options = keep.map((c): Option => ({ id: `balik:${c.uid}`, label: `Balikin ${short(g, c)} (Lv${def(g, c).level})`, hint: def(g, c).level > 3 ? (low >= 4 && def(g, c).level === 4 ? -1 : def(g, c).level) : -2, uids: [c.uid] }));
      const id = yield* ask(g, side, "mulligan", `Kartu awal: ada yang mau dibalikin? (${back.length} dipilih)`, [{ id: "cukup", label: "Cukup", hint: 0 }, ...options]);
      if (id === "cukup") break;
      const card = keep.find((c) => `balik:${c.uid}` === id);
      if (card) back.push(card);
    }
    for (const card of back) {
      takeFromHand(g, card);
      player(g, side).deck.push(card);
    }
    if (back.length > 0) {
      player(g, side).hand.push(...player(g, side).deck.splice(0, back.length));
      shuffle(g, player(g, side).deck);
    }
    say(g, side, "info", `${player(g, side).name} ganti ${back.length} kartu awal`, { act: `ganti ${back.length} kartu awal` });
  }
}

function* turn(g: Game): Steps {
  const { state } = g;
  const side = state.active;
  if (state.phase === "start") {
    if (state.turn > TURN_CAP) finish(g, null, `${TURN_CAP} giliran lewat`);
    Object.assign(state, { calls: 0, based: false, skipBattle: false, counterCalled: [false, false], uses: {}, memo: {}, callsBy: [0, 0], attackLog: [], stage: 0 });
    for (const p of state.players) for (const u of p.units) Object.assign(u, { attacks: 0, extraAttacks: 0 });
    say(g, side, "turn", `Giliran ${state.turn}: ${player(g, side).name}`);
    emit(g, { type: "turnStart", side });
    yield* flush(g);
    draw(g, side, 2);
    yield* flush(g);
    state.phase = "action";
  }
  if (state.phase === "action") {
    yield* actionPhase(g, side);
    state.phase = state.turn === 1 || state.skipBattle ? "counter" : "arrange";
  }
  if (state.phase === "arrange") {
    yield* flush(g);
    yield* arrange(g, side);
    state.phase = "attack";
    yield* flush(g);
  }
  if (state.phase === "attack") {
    yield* attackPhase(g, side);
    state.counterCalled = [false, false];
    state.phase = "counter";
    yield* flush(g);
  }
  yield* counterPhase(g, side);
  yield* endPhase(g, side);
  Object.assign(state, { phase: "start", turn: state.turn + 1, active: other(side) });
}

export function* play(g: Game): Steps {
  try {
    if (g.state.phase === "setup") {
      yield* setup(g);
      g.state.phase = "start";
    }
    for (;;) yield* turn(g);
  } catch (reason) {
    if (reason !== GAME_OVER) throw reason;
  }
}
