import { short } from "../sim/engine.js";
import { other, type Card, type Decision, type Game, type LogEntry, type Modifier, type Option, type Player, type Side, type State, type Unit } from "../sim/model.js";
import { newState } from "../sim/session.js";

export type Viewer = Side | null;

const HIDDEN = { hand: 1000, deck: 2000, down: 3000 } as const;
const sides: readonly Side[] = [0, 1];

const uidsShown = (game: Game, decision: Decision | null, viewer: Viewer): ReadonlySet<number> => {
  if (!decision || decision.side !== viewer) return new Set();
  const all = new Map(
    game.state.players.flatMap((p) => [...p.deck, ...p.hand, ...p.units.map((u) => u.card)]).map((card) => [card.uid, card]),
  );
  return new Set(
    decision.options.flatMap((option) =>
      (option.uids ?? []).filter((uid) => {
        const card = all.get(uid);
        return card !== undefined && option.label.includes(short(game, card));
      }),
    ),
  );
};

const aliasesFor = (game: Game, decision: Decision | null, viewer: Viewer): ReadonlyMap<number, number> => {
  const shown = uidsShown(game, decision, viewer);
  const numbered = (cards: Card[], from: number, side: Side): [number, number][] =>
    cards.filter((card) => !shown.has(card.uid)).map((card, index) => [card.uid, from + side * 100 + index + 1]);
  return new Map(
    sides.flatMap((side) => {
      const p = game.state.players[side];
      const mine = side === viewer;
      return [
        ...numbered(p.deck, HIDDEN.deck, side),
        ...(mine ? [] : numbered(p.hand, HIDDEN.hand, side)),
        ...(mine ? [] : numbered(p.units.filter((u) => u.faceDown).map((u) => u.card), HIDDEN.down, side)),
      ];
    }),
  );
};

type Aliases = ReadonlyMap<number, number>;

const publicCard = (card: Card, side: Side, aliases: Aliases): Card => {
  const alias = aliases.get(card.uid);
  return alias === undefined ? { uid: card.uid, no: card.no, owner: card.owner } : { uid: alias, no: "", owner: side };
};
const hiddenFirst = (cards: Card[]): Card[] => [...cards.filter((c) => c.no === ""), ...cards.filter((c) => c.no !== "").sort((a, b) => a.uid - b.uid)];
const publicMod = ({ stat, op, value, by, stamp }: Modifier): Modifier => ({ stat, op, value, by, stamp });

const publicUnit = (unit: Unit, aliases: Aliases): Unit => {
  const card = publicCard(unit.card, unit.side, aliases);
  const down = unit.faceDown;
  return {
    card,
    side: unit.side,
    place: unit.place,
    faceDown: down,
    attached: down ? [] : unit.attached.map((each) => publicCard(each, unit.side, aliases)),
    placedTurn: unit.placedTurn,
    movedTurn: unit.movedTurn,
    attacks: unit.attacks,
    extraAttacks: unit.extraAttacks,
    mods: down ? [] : unit.mods.map(publicMod),
    autos: down ? [] : unit.autos.map(publicMod),
    flags: down ? [] : unit.flags.map(({ name, until }) => ({ name, until })),
    autoFlags: down ? [] : [...unit.autoFlags],
  };
};

const publicPlayer = (player: Player, side: Side, viewer: Viewer, aliases: Aliases): Player => {
  const hand = player.hand.map((card) => publicCard(card, side, aliases));
  return {
    name: player.name,
    points: player.points,
    deck: hiddenFirst(player.deck.map((card) => publicCard(card, side, aliases))),
    hand: side === viewer ? hand : hiddenFirst(hand),
    retreat: player.retreat.map((card) => publicCard(card, side, aliases)),
    void: player.void.map((card) => publicCard(card, side, aliases)),
    units: player.units.map((unit) => publicUnit(unit, aliases)),
  };
};

export const publicState = (game: Game, decision: Decision | null, viewer: Viewer): State => {
  const { state } = game;
  const aliases = aliasesFor(game, decision, viewer);
  return {
    ...newState({ seed: 0, decks: ["", ""], names: ["", ""], first: 0 }),
    turn: state.turn,
    first: state.first,
    active: state.active,
    phase: state.phase,
    stage: state.stage,
    calls: state.calls,
    based: state.based,
    skipBattle: state.skipBattle,
    counterCalled: [state.counterCalled[0], state.counterCalled[1]],
    winner: state.winner,
    endReason: state.endReason,
    freeHand: state.freeHand,
    players: [publicPlayer(state.players[0], 0, viewer, aliases), publicPlayer(state.players[1], 1, viewer, aliases)],
  };
};

const publicOption = (option: Option, aliases: Aliases): Option => {
  const hidden = new Map((option.uids ?? []).flatMap((uid): [string, string][] => (aliases.has(uid) ? [[String(uid), String(aliases.get(uid))]] : [])));
  return {
    id: hidden.size ? option.id.replace(/\d+/g, (digits) => hidden.get(digits) ?? digits) : option.id,
    label: option.label,
    hint: 0,
    ...(option.uids ? { uids: option.uids.map((uid) => aliases.get(uid) ?? uid) } : {}),
    ...(option.slot ? { slot: option.slot } : {}),
  };
};

export const publicDecision = (game: Game, decision: Decision | null, viewer: Viewer): Decision | null => {
  if (!decision || decision.side !== viewer) return null;
  const aliases = aliasesFor(game, decision, viewer);
  return {
    side: decision.side,
    kind: decision.kind,
    prompt: decision.prompt,
    options: decision.options.map((option) => publicOption(option, aliases)),
    ...(decision.source ? { source: decision.source } : {}),
    ...(decision.checkpoint ? { checkpoint: true } : {}),
  };
};

export const realChoice = (game: Game, decision: Decision, offered: string): string | null => {
  const index = publicDecision(game, decision, decision.side)?.options.findIndex((option) => option.id === offered) ?? -1;
  return decision.options[index]?.id ?? null;
};

export const publicLogs = (game: Game, logs: readonly LogEntry[], viewer: Viewer): LogEntry[] =>
  logs.flatMap((entry) => {
    const mine = entry.side === viewer;
    if (entry.miss && !mine) return [];
    const named = (numbers: string[] | undefined): string[] =>
      (numbers ?? []).filter((no) => entry.text.includes(short(game, { uid: 0, no, owner: other(entry.side) })));
    return [
      {
        turn: entry.turn,
        side: entry.side,
        tone: entry.tone,
        text: entry.text,
        ...(entry.cards ? { cards: named(entry.cards) } : {}),
        ...(entry.to ? { to: named(entry.to) } : {}),
        ...(entry.act === undefined ? {} : { act: entry.act }),
        ...(entry.lead === undefined ? {} : { lead: entry.lead }),
        ...(entry.miss ? { miss: true } : {}),
        ...(mine && entry.secretText !== undefined ? { secretText: entry.secretText } : {}),
        ...(mine && entry.secretCards ? { secretCards: [...entry.secretCards] } : {}),
      },
    ];
  });
