import { base, findUnit, freePlaces, handLevel, level, player, power } from "../../../src/sim/engine.js";
import { payments } from "../../../src/sim/flow.js";
import { BASE_LIMIT, SLOTS, other, type Card, type Decision, type Game, type Option, type Place, type Side, type Slot, type State, type Unit } from "../../../src/sim/model.js";
import { choose, fork, type Session } from "../../../src/sim/session.js";
import type { Clash } from "../../../src/room/clash.js";
import { callFact, clashFact, coverBadge, plainName, reachBadge } from "./advice.js";
import { spotsOf } from "./spots.js";

export type Goal = { mine: boolean; place: Place; badge?: string };
export type Layout = Readonly<Record<Slot, number | null>>;
export type Draft = { picked: string | null; marked: number[]; layout: Layout | null; baseMenu: boolean; pile: string | null; trayShut: boolean };
export type Plan = { place: Place | null; hidden: number[] };
export type Move = { ids: string[]; plan: Plan };
export type Outcome = { draft: Draft } | { move: Move };
export type Aim = { spot: string; ids: string[] };
export type Button = { act: string; label: string; main: boolean };
export type Table = {
  strong: string[];
  soft: string[];
  marked: string[];
  goals: Goal[];
  title: string;
  hint: string;
  card: string;
  buttons: Button[];
  bubble: Button[];
  tray: { title: string; options: Option[] } | null;
};

export const NO_DRAFT: Draft = { picked: null, marked: [], layout: null, baseMenu: false, pile: null, trayShut: false };
export const NO_PLAN: Plan = { place: null, hidden: [] };
const move = (ids: string[], plan: Plan = NO_PLAN): Outcome => ({ move: { ids, plan } });
const verbOf = (o: Option): string => o.id.split(":")[0] ?? "";
const SPATIAL = new Set(["panggil", "counter", "pindah", "serang", "target"]);
const isPile = (spot: string): boolean => /^(retreat|void|deck)-/.test(spot);
const spotUid = (spot: string): number => Number(spot.split("-")[1]);

const allCards = (state: State): Card[] => state.players.flatMap((p) => [...p.deck, ...p.hand, ...p.retreat, ...p.void, ...p.units.flatMap((u) => [u.card, ...u.attached])]);
export const cardOf = (state: State, uid: number): Card | undefined => allCards(state).find((c) => c.uid === uid);

const twinKey = (g: Game, me: Side, uid: number): string | null => {
  const held = player(g, me).hand.find((c) => c.uid === uid);
  if (held) return `hand:${held.no}`;
  const unit = findUnit(g, uid);
  return unit?.faceDown && unit.side === me ? `tutup:${unit.card.no}` : null;
};
export const optionsAt = (g: Game, decision: Decision, me: Side, spot: string): Option[] => {
  const spots = spotsOf(g.state);
  const exact = decision.options.filter((o) => o.uids?.some((uid) => spots.get(uid) === spot));
  if (exact.length || isPile(spot)) return exact;
  const key = twinKey(g, me, spotUid(spot));
  return key === null ? [] : decision.options.filter((o) => o.uids?.some((uid) => twinKey(g, me, uid) === key));
};

type Mode = "mulligan" | "sacrifice" | "arrange" | "place" | "optional" | "pick" | "aim" | "direct" | "tray";
export const modeOf = (g: Game, decision: Decision): Mode => {
  const { kind, options } = decision;
  if (kind === "mulligan" || kind === "sacrifice" || kind === "arrange" || kind === "place" || kind === "optional") return kind;
  if (kind === "action" || kind === "counter" || kind === "attack") return "pick";
  if (options.every((o) => verbOf(o) === "target")) return "aim";
  const spots = spotsOf(g.state);
  const shown = options.filter((o) => o.uids?.length).map((o) => ({ uid: o.uids?.[0] ?? 0, spot: spots.get(o.uids?.[0] ?? 0) ?? "" }));
  const onTable = shown.every(({ uid, spot }) => spot === `hand-${uid}` || spot === `unit-${uid}`);
  return onTable && new Set(shown.map((s) => s.spot)).size === shown.length ? "direct" : "tray";
};

const paymentsFor = (g: Game, me: Side, card: Card): Unit[][] => payments(g, me, card, handLevel(g, card)).map((p) => p.units);
const callPlaces = (g: Game, me: Side, card: Card): Place[] => {
  const free = freePlaces(g, me);
  if (handLevel(g, card) <= 3) return free;
  const payable = new Set(paymentsFor(g, me, card).flat());
  const opened = SLOTS.filter((slot) => player(g, me).units.some((u) => u.place === slot && payable.has(u)));
  const baseOpens = base(g, me).length < BASE_LIMIT || base(g, me).some((u) => payable.has(u));
  return [...new Set<Place>([...free, ...opened, ...(baseOpens ? (["BASE"] as const) : [])])];
};
const isAir = (o: Option): boolean => o.id.endsWith(":air");
const goalsOf = (g: Game, me: Side, option: Option): Goal[] => {
  const verb = verbOf(option);
  const card = cardOf(g.state, option.uids?.[0] ?? -1);
  if (verb === "tutup") return [{ mine: true, place: "BASE" }];
  if ((verb === "panggil" || verb === "counter") && card) return callPlaces(g, me, card).map((place) => ({ mine: true, place }));
  if (verb === "pindah" && option.slot) return [{ mine: true, place: option.slot }];
  if ((verb === "serang" || verb === "target") && option.slot && !isAir(option)) return [{ mine: false, place: option.slot }];
  return [];
};
const sameGoal = (a: Goal, b: Goal): boolean => a.mine === b.mine && a.place === b.place;
const distinctGoals = (goals: Goal[]): Goal[] => goals.filter((x, i) => goals.findIndex((y) => sameGoal(x, y)) === i);
const fightBadge = (g: Game, attacker: Unit | undefined, me: Side, place: Place): string => {
  const foe = player(g, other(me)).units.find((u) => u.place === place);
  if (!foe) return "Poin";
  if (!attacker) return "";
  const gap = power(g, attacker) - power(g, foe);
  return gap > 0 ? "Menang" : gap === 0 ? "Seri" : "Kalah";
};

type Wallet = { open: Set<number>; hidden: number };
const walletOf = (units: Unit[]): Wallet => ({ open: new Set(units.filter((u) => !u.faceDown).map((u) => u.card.uid)), hidden: units.filter((u) => u.faceDown).length });
const markedUnits = (g: Game, marked: number[]): Unit[] => marked.flatMap((uid) => findUnit(g, uid) ?? []);
const fits = (part: Wallet, whole: Wallet): boolean => [...part.open].every((uid) => whole.open.has(uid)) && part.hidden <= whole.hidden;
const equal = (a: Wallet, b: Wallet): boolean => fits(a, b) && fits(b, a);
const priceOptions = (g: Game, decision: Decision): { option: Option; wallet: Wallet }[] =>
  decision.options.map((option) => ({ option, wallet: walletOf(markedUnits(g, option.uids ?? [])) }));
const canMark = (g: Game, decision: Decision, marked: number[]): boolean => {
  const wallet = walletOf(markedUnits(g, marked));
  return priceOptions(g, decision).some((p) => fits(wallet, p.wallet));
};
const paidWith = (g: Game, decision: Decision, marked: number[]): Option | undefined => {
  const wallet = walletOf(markedUnits(g, marked));
  return priceOptions(g, decision).find((p) => equal(wallet, p.wallet))?.option;
};

export const layoutOf = (state: State, me: Side): Layout => {
  const at = (slot: Slot): number | null => state.players[me].units.find((u) => u.place === slot)?.card.uid ?? null;
  return { FRONT: at("FRONT"), WING_L: at("WING_L"), WING_R: at("WING_R"), BACK: at("BACK") };
};
export const withLayout = (state: State, me: Side, layout: Layout): State => {
  const placeOf = (u: Unit): Place => SLOTS.find((slot) => layout[slot] === u.card.uid) ?? u.place;
  const moved = { ...state.players[me], units: state.players[me].units.map((u) => ({ ...u, place: placeOf(u) })) };
  return { ...state, players: me === 0 ? [moved, state.players[1]] : [state.players[0], moved] };
};
const layoutChoice = (state: State, me: Side, layout: Layout): string => {
  const now = layoutOf(state, me);
  return SLOTS.every((slot) => now[slot] === layout[slot]) ? "tetap" : `atur:${SLOTS.map((slot) => layout[slot] ?? "-").join(":")}`;
};

const button = (act: string, label: string, main = false): Button => ({ act, label, main });
const QUIET = new Set(["lewat", "cukup", "tahan"]);
const plainButtons = (decision: Decision, busy = false): Button[] =>
  decision.options.filter((o) => !o.uids?.length && !o.slot).map((o) => button(`choose:${o.id}`, o.label, !busy && !QUIET.has(o.id)));
const mySpots = (g: Game, me: Side): string[] => {
  const spots = spotsOf(g.state);
  const seen = [...player(g, me).hand, ...player(g, me).retreat, ...player(g, me).void, ...g.state.players.flatMap((p) => p.units.map((u) => u.card))];
  return [...new Set(seen.map((c) => spots.get(c.uid) ?? ""))];
};

export const tableOf = (g: Game, decision: Decision, draft: Draft, me: Side, clash: Clash | null = null): Table => {
  const { state } = g;
  const blank: Table = { strong: [], soft: [], marked: [], goals: [], title: decision.prompt, hint: "", card: "", buttons: [], bubble: [], tray: null };
  const lit = mySpots(g, me).filter((spot) => optionsAt(g, decision, me, spot).length > 0);
  const mode = modeOf(g, decision);
  if (mode === "mulligan") {
    const count = draft.marked.length;
    const last = cardOf(state, draft.marked.at(-1) ?? -1);
    return { ...blank, card: last?.no ?? "", soft: lit, marked: draft.marked.map((uid) => `hand-${uid}`), title: last ? `Tukar ${plainName(g, last)}?` : "Kartu awal lu", hint: "Klik kartu yang mau lu tukar.", buttons: [button("mulligan", count ? `Tukar ${count} kartu` : "Simpan semua", true)] };
  }
  if (mode === "sacrifice") {
    const units = player(g, me).units;
    const strong = units.filter((u) => !draft.marked.includes(u.card.uid) && canMark(g, decision, [...draft.marked, u.card.uid]));
    const worth = markedUnits(g, draft.marked).reduce((sum, u) => sum + (u.faceDown ? 1 : level(g, u)), 0);
    const ready = paidWith(g, decision, draft.marked);
    return {
      ...blank,
      strong: strong.map((u) => `unit-${u.card.uid}`),
      marked: draft.marked.map((uid) => `unit-${uid}`),
      title: ready ? "Udah cukup, panggil?" : "Klik kartu yang mau dikorbanin",
      hint: `${decision.prompt} Kepilih Lv${worth}.`,
      buttons: ready ? [button("pay", "Korbanin & panggil", true)] : [],
    };
  }
  if (mode === "arrange") {
    const units = player(g, me).units.filter((u) => u.place !== "BASE");
    const layout = draft.layout ?? layoutOf(state, me);
    const from = draft.picked === null ? null : spotUid(draft.picked);
    const goals = from === null ? [] : SLOTS.filter((slot) => layout[slot] !== from).map((place): Goal => ({ mine: true, place, badge: reachBadge(g, me, from, place) }));
    return { ...blank, strong: units.map((u) => `unit-${u.card.uid}`), goals, title: "Atur posisi sebelum nyerang", hint: from === null ? "Klik atau geser kartu buat tukar tempat." : "Klik tempat barunya.", buttons: [button("arrange", "Mulai nyerang", true)] };
  }
  if (mode === "place") return { ...blank, goals: decision.options.flatMap((o): Goal[] => (o.slot ? [{ mine: true, place: o.slot }] : [])), hint: "Klik tempat yang nyala." };
  if (mode === "optional") return { ...blank, buttons: decision.options.map((o) => button(`choose:${o.id}`, o.label, o.id === "pakai")) };
  if (mode === "aim") return { ...blank, goals: decision.options.flatMap((o) => goalsOf(g, me, o)), hint: "Klik target yang nyala.", buttons: decision.options.filter(isAir).map((o) => button(`choose:${o.id}`, o.label)) };
  if (mode === "direct") return { ...blank, strong: lit, hint: "Klik kartunya.", buttons: plainButtons(decision) };
  if (mode === "tray") {
    const tray = draft.trayShut ? null : { title: decision.prompt, options: decision.options };
    return { ...blank, tray, buttons: [button("tray", draft.trayShut ? "Lihat kartunya" : "Lihat papan", draft.trayShut), ...plainButtons(decision)] };
  }

  const useful = (spot: string): boolean => optionsAt(g, decision, me, spot).some((o) => verbOf(o) !== "tutup");
  const chosen = draft.picked === null ? [] : optionsAt(g, decision, me, draft.picked);
  const attacker = draft.picked === null ? undefined : findUnit(g, spotUid(draft.picked));
  const badgeOf = ({ mine, place }: Goal): string => {
    if (!mine) return fightBadge(g, attacker, me, place);
    if (draft.picked === null) return "";
    return decision.kind === "counter" ? coverBadge(g, me, spotUid(draft.picked), place, clash) : reachBadge(g, me, spotUid(draft.picked), place);
  };
  const goals = distinctGoals(chosen.flatMap((o) => goalsOf(g, me, o))).map((goal) => ({ ...goal, badge: badgeOf(goal) }));
  const bubble = draft.baseMenu
    ? chosen.filter((o) => goalsOf(g, me, o).some((x) => x.place === "BASE")).map((o) => (verbOf(o) === "tutup" ? button(`choose:${o.id}`, "Tutup, ambil 1 kartu", true) : button(`base:${o.id}`, "Panggil terbuka")))
    : chosen.filter((o) => !SPATIAL.has(verbOf(o)) || isAir(o)).map((o) => (verbOf(o) === "tutup" ? button(`choose:${o.id}`, "Tutup di BASE, ambil 1 kartu") : button(`choose:${o.id}`, o.label.replace(/^Efek .+?\): /, "Efek: "), true)));
  const pile = draft.pile === null ? null : { title: "Pilih kartunya", options: optionsAt(g, decision, me, draft.pile) };
  const limit = state.turn === 1 ? 1 : 3;
  const card = draft.picked === null ? undefined : cardOf(state, spotUid(draft.picked));
  const left = Math.max(0, limit - state.calls);
  const fromHand = card !== undefined && player(g, me).hand.includes(card);
  const fact = card && fromHand && decision.kind === "action" ? callFact(g, me, card, chosen.some((o) => verbOf(o) === "panggil"), left) : "";
  const name = card ? `${plainName(g, card)}${fact ? `: ${fact}` : decision.kind === "attack" ? " nyerang siapa?" : ""}` : "";
  const words =
    draft.picked !== null
      ? { title: name, hint: goals.length ? (decision.kind === "attack" ? "Klik target yang nyala." : "Klik tempat yang nyala.") : "Pilih di kartunya." }
      : decision.kind === "action"
        ? { title: `Giliran lu, sisa panggil ${left}`, hint: left === 0 && decision.options.some((o) => verbOf(o) === "tutup") ? "Masih bisa tutup 1 kartu di BASE, nanti ambil 1 kartu." : lit.length ? "Klik kartu yang nyala terus klik tempatnya, atau langsung geser." : "Udah nggak ada yang bisa dimainin, klik Selesai." }
        : decision.kind === "attack"
          ? { title: decision.prompt, hint: "Klik kartu yang nyerang, atau geser ke targetnya." }
          : { title: decision.prompt, hint: clashFact(g, me, clash) || "Klik kartu yang nyala kalau mau dipakai, atau Lewat." };
  return { ...blank, ...words, card: card?.no ?? "", strong: lit.filter(useful), soft: lit.filter((s) => !useful(s)), goals, bubble, tray: pile, buttons: plainButtons(decision, lit.some(useful)) };
};

export const aimsOf = (session: Session, me: Side, spot: string): Aim[] => {
  const { game, decision } = session;
  if (!decision || decision.side !== me || modeOf(game, decision) !== "pick") return [];
  const [effect, ...others] = optionsAt(game, decision, me, spot).filter((o) => verbOf(o) === "efek");
  const trial = effect && others.length === 0 ? fork(session) : null;
  if (!effect || !trial?.decision?.options.some((o) => o.id === effect.id)) return [];
  choose(trial, effect.id);
  const next = trial.decision;
  if (next.side !== me || next.kind !== "target") return [];
  return next.options.flatMap((o): Aim[] => {
    const uid = o.uids?.length === 1 ? o.uids[0] : undefined;
    return uid !== undefined && findUnit(trial.game, uid) && findUnit(game, uid) ? [{ spot: `unit-${uid}`, ids: [effect.id, o.id] }] : [];
  });
};

const toggled = (list: number[], uid: number): number[] => (list.includes(uid) ? list.filter((x) => x !== uid) : [...list, uid]);
const swapped = (layout: Layout, uid: number, to: Slot): Layout => {
  const from = SLOTS.find((slot) => layout[slot] === uid);
  return from ? { ...layout, [from]: layout[to], [to]: uid } : layout;
};

export const tapGoal = (g: Game, decision: Decision, draft: Draft, me: Side, goal: Goal): Outcome | null => {
  const mode = modeOf(g, decision);
  if (!tableOf(g, decision, draft, me).goals.some((x) => sameGoal(x, goal))) return null;
  if (mode === "place" || mode === "aim") {
    const option = decision.options.find((o) => o.slot === goal.place && !isAir(o));
    return option ? move([option.id]) : null;
  }
  if (draft.picked === null) return null;
  if (mode === "arrange") return goal.place === "BASE" ? null : { draft: { ...NO_DRAFT, layout: swapped(draft.layout ?? layoutOf(g.state, me), spotUid(draft.picked), goal.place) } };
  const matching = optionsAt(g, decision, me, draft.picked).filter((o) => goalsOf(g, me, o).some((x) => sameGoal(x, goal)));
  const [only] = matching;
  if (!only) return null;
  return matching.length > 1 ? { draft: { ...draft, baseMenu: true } } : move([only.id], { ...NO_PLAN, place: goal.place });
};
export const tapSpot = (g: Game, decision: Decision, draft: Draft, me: Side, spot: string): Outcome | null => {
  const mode = modeOf(g, decision);
  const table = tableOf(g, decision, draft, me);
  if (![...table.strong, ...table.soft, ...table.marked].includes(spot)) return null;
  const uid = spotUid(spot);
  if (mode === "mulligan" || mode === "sacrifice") return { draft: { ...draft, marked: toggled(draft.marked, uid) } };
  if (mode === "direct") {
    const [only] = optionsAt(g, decision, me, spot);
    return only ? move([only.id]) : null;
  }
  if (isPile(spot)) return { draft: { ...NO_DRAFT, pile: spot } };
  return { draft: { ...NO_DRAFT, layout: draft.layout, picked: draft.picked === spot ? null : spot } };
};
export const press = (g: Game, decision: Decision, draft: Draft, plan: Plan, me: Side, act: string): Outcome | null => {
  const id = act.slice(act.indexOf(":") + 1);
  if (act === "mulligan") return move([...draft.marked.map((uid) => `balik:${uid}`), ...(draft.marked.length < player(g, me).hand.length ? ["cukup"] : [])]);
  if (act === "arrange") return move([layoutChoice(g.state, me, draft.layout ?? layoutOf(g.state, me))]);
  if (act === "tray") return { draft: { ...draft, trayShut: !draft.trayShut } };
  if (act === "pay") {
    const paid = paidWith(g, decision, draft.marked);
    const hidden = markedUnits(g, draft.marked).filter((u) => u.faceDown).map((u) => u.card.uid);
    return paid ? move([paid.id], { ...plan, hidden }) : null;
  }
  if (!decision.options.some((o) => o.id === id)) return null;
  return act.startsWith("base:") ? move([id], { ...NO_PLAN, place: "BASE" }) : act.startsWith("choose:") ? move([id]) : null;
};

export const autoAnswer = (g: Game, decision: Decision, plan: Plan, me: Side): { id: string; plan: Plan } | null => {
  if (decision.side !== me) return null;
  if (decision.kind === "place" && plan.place) {
    const wanted = decision.options.find((o) => o.slot === plan.place);
    return wanted ? { id: wanted.id, plan: NO_PLAN } : null;
  }
  if (decision.kind !== "target" || decision.source !== undefined) return null;
  const uid = plan.hidden.find((x) => findUnit(g, x)?.faceDown && optionsAt(g, decision, me, `unit-${x}`).length > 0);
  const option = uid === undefined ? undefined : optionsAt(g, decision, me, `unit-${uid}`)[0];
  return option ? { id: option.id, plan: { ...plan, hidden: plan.hidden.filter((x) => x !== uid) } } : null;
};
export const openingDraft = (g: Game, decision: Decision, plan: Plan, me: Side): Draft => {
  if (decision.kind === "attack") {
    const attackers = [...new Set(decision.options.flatMap((o) => o.uids ?? []))];
    return attackers.length === 1 ? { ...NO_DRAFT, picked: `unit-${attackers[0]}` } : NO_DRAFT;
  }
  if (decision.kind !== "sacrifice" || plan.place === null || plan.place === "BASE") return NO_DRAFT;
  const held = player(g, me).units.find((u) => u.place === plan.place);
  return held && canMark(g, decision, [held.card.uid]) ? { ...NO_DRAFT, marked: [held.card.uid] } : NO_DRAFT;
};

const CALLS = /^(panggil|counter):/;
export const callStart = (choices: readonly { id: string }[]): number => {
  for (let i = choices.length - 1; i >= 0; i--) {
    const id = choices[i]?.id ?? "";
    if (CALLS.test(id)) return i;
    if (!/^[sc][\d-]*$/.test(id)) return -1;
  }
  return -1;
};
