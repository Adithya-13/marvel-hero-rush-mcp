import { installScripts, type Script } from "./engine.js";
import { play } from "./flow.js";
import { expand } from "./decks.js";
import { SCRIPTS } from "./library.js";
import { type Card, type Cards, type Decision, type Game, type LogEntry, type Modifier, type Player, type Side, type State, type Unit } from "./model.js";

installScripts(SCRIPTS);

const admitted = new WeakSet<Cards>();
const plain = (cards: Cards): [string, Script][] => [...cards.values()].filter((card) => card.text === "").map((card) => [card.no, {}]);
const admit = (cards: Cards): void => {
  if (admitted.has(cards)) return;
  admitted.add(cards);
  installScripts(new Map([...plain(cards), ...SCRIPTS]));
};
export const isPlayable = (cards: Cards, no: string): boolean => SCRIPTS.has(no) || cards.get(no)?.text === "";

export type Setup = { seed: number; decks: [string, string]; names: [string, string]; first: Side; freeHand?: Side | "both" };
export type Choice = { id: string; why?: string };
export type GameRecord = { setup: Setup; choices: Choice[] };

export type Session = {
  game: Game;
  steps: Generator<Decision, void, string>;
  decision: Decision | null;
  saved: State;
  since: string[];
};

const newPlayer = (name: string, list: string[], owner: Side): Player => ({
  name,
  deck: list.map((no, i): Card => ({ uid: owner * 100 + i + 1, no, owner })),
  hand: [],
  retreat: [],
  void: [],
  units: [],
  points: 0,
});

export const newState = (setup: Setup): State => ({
  rng: setup.seed | 0,
  stamp: 0,
  turn: 1,
  first: setup.first,
  active: setup.first,
  phase: "setup",
  stage: 0,
  players: [newPlayer(setup.names[0], expand(setup.decks[0]), 0), newPlayer(setup.names[1], expand(setup.decks[1]), 1)],
  calls: 0,
  based: false,
  skipBattle: false,
  counterCalled: [false, false],
  uses: {},
  memo: {},
  callsBy: [0, 0],
  attackLog: [],
  winner: null,
  endReason: null,
  freeHand: setup.freeHand,
});

const cloneMods = (mods: Modifier[]): Modifier[] => mods.map((m) => ({ ...m }));
const cloneUnit = (u: Unit): Unit => ({ ...u, attached: [...u.attached], mods: cloneMods(u.mods), autos: cloneMods(u.autos), flags: u.flags.map((f) => ({ ...f })), autoFlags: [...u.autoFlags] });
const clonePlayer = (p: Player): Player => ({ ...p, deck: [...p.deck], hand: [...p.hand], retreat: [...p.retreat], void: [...p.void], units: p.units.map(cloneUnit) });
export const cloneState = (s: State): State => ({
  ...s,
  players: [clonePlayer(s.players[0]), clonePlayer(s.players[1])],
  counterCalled: [s.counterCalled[0], s.counterCalled[1]],
  uses: { ...s.uses },
  memo: { ...s.memo },
  callsBy: [s.callsBy[0], s.callsBy[1]],
  attackLog: s.attackLog.map((a) => ({ ...a })),
});

const silent = (): void => undefined;
const advance = (session: Session, answer?: string): void => {
  const next = answer === undefined ? session.steps.next() : session.steps.next(answer);
  session.decision = next.done ? null : next.value;
  if (session.decision?.checkpoint) {
    session.saved = cloneState(session.game.state);
    session.since = [];
  }
};

export const begin = (state: State, cards: Cards, log: (e: LogEntry) => void = silent): Session => {
  admit(cards);
  const game: Game = { state, cards, log };
  const session: Session = { game, steps: play(game), decision: null, saved: cloneState(state), since: [] };
  advance(session);
  return session;
};
export const choose = (session: Session, id: string): void => {
  if (!session.decision) throw new Error("Game sudah selesai");
  if (!session.decision.options.some((o) => o.id === id)) throw new Error(`Pilihan ${id} tidak ada`);
  session.since.push(id);
  advance(session, id);
};
export const fork = (session: Session, adjust: (s: State) => void = silent): Session | null => {
  const state = cloneState(session.saved);
  adjust(state);
  const copy = begin(state, session.game.cards);
  for (const id of session.since) {
    if (!copy.decision?.options.some((o) => o.id === id)) return null;
    choose(copy, id);
  }
  const same = copy.decision && session.decision && copy.decision.kind === session.decision.kind && copy.decision.side === session.decision.side;
  return same ? copy : null;
};
export const replay = (record: GameRecord, cards: Cards, log: (e: LogEntry) => void = silent): Session => {
  const session = begin(newState(record.setup), cards, log);
  record.choices.forEach((c) => choose(session, c.id));
  return session;
};
