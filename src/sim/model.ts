export type Side = 0 | 1;
export type Slot = "FRONT" | "WING_L" | "WING_R" | "BACK";
export type Place = Slot | "BASE";
export type Stat = "level" | "range" | "power";

export type CardDef = {
  no: string;
  name: string;
  level: number;
  power: number;
  range: number;
  color: string;
  traits: string[];
  text: string;
};

export type Card = { uid: number; no: string; owner: Side };

export type Modifier = {
  stat: Stat;
  op: "add" | "set";
  value: number;
  by: Side;
  stamp: number;
  key?: string;
};

export type Unit = {
  card: Card;
  side: Side;
  place: Place;
  faceDown: boolean;
  attached: Card[];
  placedTurn: number;
  movedTurn: number;
  attacks: number;
  extraAttacks: number;
  mods: Modifier[];
  autos: Modifier[];
};

export type Player = {
  name: string;
  deck: Card[];
  hand: Card[];
  retreat: Card[];
  void: Card[];
  units: Unit[];
  points: number;
};

export type Phase = "setup" | "start" | "action" | "arrange" | "attack" | "counter" | "end";

export type State = {
  rng: number;
  stamp: number;
  turn: number;
  first: Side;
  active: Side;
  phase: Phase;
  stage: 0 | 1 | 2;
  players: [Player, Player];
  calls: number;
  freeHand?: Side | undefined;
  based: boolean;
  skipBattle: boolean;
  counterCalled: [boolean, boolean];
  uses: Record<string, number>;
  winner: Side | null;
  endReason: string | null;
};

export type LeaveReason = "fight" | "effect" | "rule";

export type GameEvent =
  | { type: "enter"; uid: number; side: Side; place: Place; byCall: boolean; attached: boolean }
  | { type: "retreated"; card: Card; side: Side; from: Place; reason: LeaveReason; by: Side; level: number }
  | { type: "void"; card: Card; side: Side; from: "RETREAT" | "HAND" | "FIELD"; by: Side }
  | { type: "powerMinus"; uid: number; side: Side; place: Place }
  | { type: "attack"; uid: number; side: Side; target: Slot; unit: Unit }
  | { type: "attacked"; uid: number; side: Side; attacker: Unit }
  | { type: "won"; uid: number; side: Side }
  | { type: "revealed"; side: Side }
  | { type: "turnStart"; side: Side }
  | { type: "turnEnd"; side: Side };

export type DecisionKind =
  | "mulligan"
  | "action"
  | "sacrifice"
  | "place"
  | "optional"
  | "target"
  | "order"
  | "arrange"
  | "attack"
  | "counter"
  | "discard";

export type Option = { id: string; label: string; hint: number; uids?: number[]; slot?: Place };

export type Decision = {
  side: Side;
  kind: DecisionKind;
  prompt: string;
  options: Option[];
  source?: string;
  checkpoint?: boolean;
};

export type LogEntry = {
  turn: number;
  side: Side;
  tone: "turn" | "play" | "effect" | "fight" | "point" | "info" | "win";
  text: string;
  secretText?: string;
  cards?: string[];
  secretCards?: string[];
  to?: string[];
  act?: string;
  miss?: boolean;
  lead?: boolean;
};

export type Cards = ReadonlyMap<string, CardDef>;
export type Game = { state: State; cards: Cards; log: (entry: LogEntry) => void };
export type Steps<T = void> = Generator<Decision, T, string>;

export const SLOTS: readonly Slot[] = ["FRONT", "WING_L", "WING_R", "BACK"];
export const BASE_LIMIT = 6;
export const HAND_LIMIT = 9;
export const GOAL = 9;
export const TURN_CAP = 80;

export const other = (side: Side): Side => (side === 0 ? 1 : 0);
export const isBattle = (place: Place): place is Slot => place !== "BASE";
export const isWing = (place: Place): boolean => place === "WING_L" || place === "WING_R";
export const depth = (slot: Slot): number => (slot === "FRONT" ? 0 : slot === "BACK" ? 2 : 1);
export const distance = (from: Slot, to: Slot): number => depth(from) + depth(to) + 1;

export const placeLabel: Record<Place, string> = {
  FRONT: "FRONT",
  WING_L: "WING kiri",
  WING_R: "WING kanan",
  BACK: "BACK",
  BASE: "BASE",
};
