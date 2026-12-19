import type { SavedGame } from "../game/schema.js";
import { expand } from "../sim/decks.js";
import { other, type Cards, type Decision, type Game, type LogEntry, type Side } from "../sim/model.js";
import { begin, choose, newState, type GameRecord, type Session } from "../sim/session.js";
import { clashAfter, isClashing, strikeOf, type Clash, type Strike } from "./clash.js";
import { publicDecision, publicLogs, publicState, realChoice, type Viewer } from "./redact.js";
import type { DeckPick, Ending, LobbyMessage, TableMessage } from "./schema.js";

export const DECISION_MS = 90_000;
export const AWAY_LIMIT_MS = 180_000;
export const STALE_MS = 70_000;
export const ROOM_LIFE_MS = 24 * 60 * 60 * 1000;
export const SAVE_RETRY_MS = 60_000;
export const MAX_CHOICES = 4000;

export type Member = { userId: string; name: string };
export type Seat = Member & DeckPick & { awaySince: number | null; awayMs: number; saved: boolean };
export type Room = {
  code: string;
  createdAt: number;
  host: Seat;
  guest: Seat | null;
  record: GameRecord | null;
  turnEndsAt: number | null;
  ending: Ending | null;
  endedAt: number | null;
};
export type Live = { room: Room; session: Session | null; logs: LogEntry[]; strike: Strike | null; clash: Clash | null };
export type Random = (below: number) => number;

const PASSES: ReadonlySet<string> = new Set(["selesai", "tahan", "lewat", "cukup", "tetap"]);

const sitDown = (member: Member, { deckName, deck }: DeckPick): Seat => ({ userId: member.userId, name: member.name, deckName, deck, awaySince: null, awayMs: 0, saved: false });

export const openRoom = (code: string, host: Member, pick: DeckPick, now: number): Room => ({
  code,
  createdAt: now,
  host: sitDown(host, pick),
  guest: null,
  record: null,
  turnEndsAt: null,
  ending: null,
  endedAt: null,
});

export const seatOf = (room: Room, userId: string | null): Viewer =>
  userId === null ? null : room.host.userId === userId ? 0 : room.guest?.userId === userId ? 1 : null;

const scattered = (deck: string, random: Random): string => {
  const cards = expand(deck);
  return cards
    .reduce<string[]>((mixed, card, index) => {
      const at = random(index + 1);
      return at === index ? [...mixed, card] : [...mixed.slice(0, at), card, ...mixed.slice(at + 1), mixed[at] ?? card];
    }, [])
    .map((no) => `${no}x1`)
    .join(" ");
};

const pendingDeadline = (session: Session, now: number): number | null => (session.decision ? now + DECISION_MS : null);

const playOne = (live: Live, session: Session, id: string): void => {
  const side = session.decision?.side ?? 0;
  const clash = clashAfter(session.game, live.clash, side, id);
  choose(session, id);
  live.strike = strikeOf(side, id);
  live.clash = isClashing(session.game, session.decision) ? clash : null;
};

export const wake = (room: Room, cards: Cards): Live => {
  const live: Live = { room, session: null, logs: [], strike: null, clash: null };
  if (!room.record) return live;
  const session = begin(newState(room.record.setup), cards, (entry) => live.logs.push(entry));
  room.record.choices.forEach(({ id }) => playOne(live, session, id));
  return { ...live, session, strike: null };
};

export const joinRoom = (room: Room, guest: Member, pick: DeckPick, cards: Cards, random: Random, now: number): Live | null => {
  if (room.guest || room.ending || room.host.userId === guest.userId) return null;
  const record: GameRecord = {
    setup: {
      seed: random(2 ** 31),
      decks: [scattered(room.host.deck, random), scattered(pick.deck, random)],
      names: [room.host.name.slice(0, 40), guest.name.slice(0, 40)],
      first: random(2) === 0 ? 0 : 1,
      freeHand: "both",
    },
    choices: [],
  };
  const live = wake({ ...room, guest: sitDown(guest, pick), record }, cards);
  return live.session ? { ...live, room: { ...live.room, turnEndsAt: pendingDeadline(live.session, now) } } : null;
};

const finishRoom = (room: Room, ending: Ending, now: number): Room => ({ ...room, ending, endedAt: now, turnEndsAt: null });

const advance = (live: Live, session: Session, id: string, now: number): Live => {
  const { record } = live.room;
  if (!record) return live;
  playOne(live, session, id);
  const choices = [...record.choices, { id }];
  const room: Room = { ...live.room, record: { ...record, choices }, turnEndsAt: pendingDeadline(session, now) };
  const { winner, endReason } = session.game.state;
  if (!session.decision) return { ...live, room: finishRoom(room, { winner, reason: endReason ?? "" }, now) };
  if (choices.length >= MAX_CHOICES) return { ...live, room: finishRoom(room, { winner: null, reason: "kepanjangan" }, now) };
  return { ...live, room };
};

export const answer = (live: Live, side: Side, offered: string, at: number, now: number): Live | null => {
  const { session, room } = live;
  if (!session?.decision || room.ending || session.decision.side !== side || room.record?.choices.length !== at) return null;
  const id = realChoice(session.game, session.decision, offered);
  return id === null ? null : advance(live, session, id, now);
};

export const defaultChoice = (decision: Decision): string => (decision.options.find(({ id }) => PASSES.has(id)) ?? decision.options[0])?.id ?? "";

const nameOf = (room: Room, side: Side): string => (side === 0 ? room.host.name : (room.guest?.name ?? ""));

export const giveUp = (live: Live, loser: Side, why: "nyerah" | "kelamaan keputus", now: number): Live =>
  !live.session || live.room.ending
    ? live
    : { ...live, strike: null, clash: null, room: finishRoom(live.room, { winner: other(loser), reason: `${nameOf(live.room, loser)} ${why}` }, now) };

export const awayTotal = (seat: Seat, now: number): number => seat.awayMs + (seat.awaySince === null ? 0 : Math.max(0, now - seat.awaySince));

const seenAt = (seat: Seat, lastSeen: number | null, now: number): Seat => {
  const online = lastSeen !== null && now - lastSeen < STALE_MS;
  if (online) return seat.awaySince === null ? seat : { ...seat, awaySince: null, awayMs: awayTotal(seat, now) };
  return seat.awaySince === null ? { ...seat, awaySince: lastSeen ?? now } : seat;
};

export const notePresence = (room: Room, lastSeen: readonly [number | null, number | null], now: number): Room => {
  if (!room.record || !room.guest || room.ending) return room;
  const host = seenAt(room.host, lastSeen[0], now);
  const guest = seenAt(room.guest, lastSeen[1], now);
  return host === room.host && guest === room.guest ? room : { ...room, host, guest };
};

export const tick = (live: Live, now: number): Live => {
  const { room, session } = live;
  if (!session?.decision || !room.guest || room.ending) return live;
  const gone = [awayTotal(room.host, now), awayTotal(room.guest, now)] as const;
  if (Math.max(...gone) >= AWAY_LIMIT_MS) return giveUp(live, gone[0] >= gone[1] ? 0 : 1, "kelamaan keputus", now);
  return room.turnEndsAt !== null && room.turnEndsAt <= now ? advance(live, session, defaultChoice(session.decision), now) : live;
};

export const isExpired = (room: Room, now: number): boolean =>
  room.record === null || room.endedAt !== null ? now >= (room.endedAt ?? room.createdAt) + ROOM_LIFE_MS : false;

export const nextAlarm = (room: Room, now: number): number => {
  if (room.endedAt !== null) {
    const expiry = room.endedAt + ROOM_LIFE_MS;
    return room.host.saved && (room.guest?.saved ?? true) ? expiry : Math.min(now + SAVE_RETRY_MS, expiry);
  }
  if (!room.record) return room.createdAt + ROOM_LIFE_MS;
  const forfeits = [room.host, room.guest].flatMap((seat) => (seat && seat.awaySince !== null ? [seat.awaySince + AWAY_LIMIT_MS - seat.awayMs] : []));
  return Math.min(room.turnEndsAt ?? now + DECISION_MS, ...forfeits);
};

export const savedGameFor = (live: Live, side: Side): SavedGame | null => {
  const { room, session } = live;
  if (!session || !room.ending || !room.record || !room.guest) return null;
  const { players, turn, first } = session.game.state;
  const seats = [room.host, room.guest] as const;
  return {
    id: room.code,
    myDeck: seats[side].deckName,
    foeDeck: seats[other(side)].deckName,
    outcome: room.ending.winner === null ? "draw" : room.ending.winner === side ? "win" : "loss",
    myPoints: players[side].points,
    foePoints: players[other(side)].points,
    turns: turn,
    wentFirst: first === side,
    record: { ...room.record, seat: side },
  };
};

export const markSaved = (room: Room, side: Side): Room =>
  side === 0 ? { ...room, host: { ...room.host, saved: true } } : { ...room, guest: room.guest && { ...room.guest, saved: true } };

export const lobbyFor = (room: Room, viewer: Viewer, signedIn: boolean): LobbyMessage => ({ type: "lobby", me: viewer, host: room.host.name, signedIn });

const awayLeft = (seat: Seat | null, now: number): number | null => (seat && seat.awaySince !== null ? Math.max(0, AWAY_LIMIT_MS - awayTotal(seat, now)) : null);

export const tableFor = (live: Live, viewer: Viewer, logs: readonly LogEntry[], fresh: boolean, now: number): TableMessage | null => {
  const { room, session } = live;
  if (!session || !room.record) return null;
  const decision = room.ending ? null : session.decision;
  const { game }: { game: Game } = session;
  return {
    type: "table",
    me: viewer,
    names: [room.record.setup.names[0], room.record.setup.names[1]],
    state: publicState(game, decision, viewer),
    decision: publicDecision(game, decision, viewer),
    waiting: decision?.side ?? null,
    at: room.record.choices.length,
    timeLeft: room.turnEndsAt === null ? null : Math.max(0, room.turnEndsAt - now),
    away: room.ending ? [null, null] : [awayLeft(room.host, now), awayLeft(room.guest, now)],
    logs: publicLogs(game, logs, viewer),
    fresh,
    strike: fresh || logs.length === 0 ? null : live.strike,
    clash: live.clash,
    ending: room.ending,
    gameId: room.ending && viewer !== null ? room.code : null,
  };
};
