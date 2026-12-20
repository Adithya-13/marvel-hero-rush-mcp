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

export type Flag = { name: string; until: number };
export type Origin = "HAND" | "RETREAT" | "VOID" | "DECK" | "FIELD";
export type Dest = "RETREAT" | "VOID" | "HAND" | "DECK";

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
  flags: Flag[];
  autoFlags: string[];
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
  freeHand?: Side | "both" | undefined;
  based: boolean;
  skipBattle: boolean;
  counterCalled: [boolean, boolean];
  uses: Record<string, number>;
  memo: Record<string, number>;
  callsBy: [number, number];
  attackLog: { attacker: number; target: number | null; slot: Slot }[];
  winner: Side | null;
  endReason: string | null;
};

export type LeaveReason = "fight" | "effect" | "rule";

export type GameEvent =
  | { type: "enter"; uid: number; side: Side; place: Place; byCall: boolean; attached: boolean; from?: Origin; paid?: number; host?: number; source?: number }
  | { type: "retreated"; card: Card; side: Side; from: Place; reason: LeaveReason; by: Side; level: number; winner?: number; source?: number }
  | { type: "followed"; card: Card; side: Side; to: Dest; reason: LeaveReason; by: Side; host: number }
  | { type: "unattached"; card: Card; side: Side; to: Dest; by: Side; host: number; source?: number }
  | { type: "attached"; uid: number; card: Card; side: Side; host: number; from: Origin; by: Side; fromPlace?: Place }
  | { type: "discarded"; card: Card; side: Side; from: "HAND" | "DECK"; byEffect: boolean; by: Side }
  | { type: "left"; card: Card; side: Side; from: Place; to: Dest; by: Side }
  | { type: "void"; card: Card; side: Side; from: "RETREAT" | "HAND" | "FIELD" | "DECK"; by: Side; source?: number }
  | { type: "toDeck"; card: Card; side: Side; end: "top" | "bottom"; from: Origin; by: Side }
  | { type: "moved"; uid: number; side: Side; from: Place; to: Place; kind: "battleBase" | "battle" | "detach" | "control" | "swap" }
  | { type: "baseUp"; uid: number; side: Side; faceDown: boolean }
  | { type: "covered"; uid: number; side: Side }
  | { type: "flipped"; uid: number; side: Side }
  | { type: "powerMinus"; uid: number; side: Side; place: Place; by?: Side; source?: number }
  | { type: "powerPlus"; uid: number; side: Side; place: Place; stat: "power" | "range"; amount: number; by: Side }
  | { type: "attack"; uid: number; side: Side; target: Slot; unit: Unit }
  | { type: "attacked"; uid: number; side: Side; attacker: Unit }
  | { type: "won"; uid: number; side: Side; loser?: number; attacking?: boolean }
  | { type: "bothLose"; uid: number; card: Card; side: Side; foe: number }
  | { type: "weakness"; uid: number; side: Side; slot: Slot }
  | { type: "point"; side: Side; count: number }
  | { type: "revealed"; side: Side; card?: Card; from?: "HAND" | "BASE" | "DECK" }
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

export const hasFreeHand = (state: State, side: Side): boolean => state.freeHand === side || state.freeHand === "both";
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
