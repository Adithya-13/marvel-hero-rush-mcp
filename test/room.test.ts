import type { DurableObjectNamespace, KVNamespace } from "@cloudflare/workers-types";
import { describe, expect, it } from "vitest";
import type { Environment } from "../src/environment.js";
import { savedGameSchema } from "../src/game/schema.js";
import { catalogCards, tableCards } from "../src/room/catalog.js";
import { deckRefusal } from "../src/room/deck.js";
import { publicLogs } from "../src/room/redact.js";
import {
  AWAY_LIMIT_MS,
  DECISION_MS,
  ROOM_LIFE_MS,
  STALE_MS,
  answer,
  awayTotal,
  defaultChoice,
  giveUp,
  isExpired,
  joinRoom,
  markSaved,
  nextAlarm,
  notePresence,
  openRoom,
  savedGameFor,
  seatOf,
  tableFor,
  tick,
  wake,
  type Live,
} from "../src/room/room.js";
import { clientMessageSchema, roomCodePattern, type TableMessage } from "../src/room/schema.js";
import { newRoomCode } from "../src/room/wire.js";
import { DECKS, expand } from "../src/sim/decks.js";
import { short } from "../src/sim/engine.js";
import { other, type Card, type Side } from "../src/sim/model.js";
import { replay } from "../src/sim/session.js";
import { handleWeb } from "../src/web/router.js";
import { startSession } from "../src/web/session.js";

const START = 1_000_000;
const seeded = (seed: number): ((below: number) => number) => {
  let state = seed;
  return (below) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
};
const deckText = (index: number): string => DECKS[index % DECKS.length]?.cards ?? "";
const host = { userId: "google:1", name: "Ana" };
const guest = { userId: "github:2", name: "Budi" };
const CODE = "abcdefghijklmnopqrst";

const started = (seed = 7, decks: readonly [number, number] = [0, 1]): Live => {
  const room = openRoom(CODE, host, { deckName: "Deck Ana", deck: deckText(decks[0]) }, START);
  const live = joinRoom(room, guest, { deckName: "Deck Budi", deck: deckText(decks[1]) }, tableCards, seeded(seed), START);
  if (!live) throw new Error("the game should start");
  return live;
};
const turnOf = (live: Live): Side => {
  const side = live.session?.decision?.side;
  if (side === undefined) throw new Error("no decision is pending");
  return side;
};
const stepsOf = (live: Live): number => live.room.record?.choices.length ?? 0;
const view = (live: Live, viewer: Side | null): TableMessage => {
  const message = tableFor(live, viewer, live.logs, true, START);
  if (!message) throw new Error("no table");
  return message;
};
const playRandomly = (live: Live, random: (below: number) => number): Live => {
  const side = turnOf(live);
  const options = view(live, side).decision?.options ?? [];
  const next = answer(live, side, options[random(options.length)]?.id ?? "", stepsOf(live), START);
  if (!next) throw new Error("an offered option was refused");
  return next;
};
const playOut = (first: Live, random: (below: number) => number, each: (live: Live) => void = () => undefined): Live => {
  let live = first;
  while (!live.room.ending) {
    each(live);
    live = playRandomly(live, random);
  }
  return live;
};

const hiddenFrom = (live: Live, viewer: Side | null): Card[] =>
  (live.session?.game.state.players ?? []).flatMap((player, side) => [
    ...player.deck,
    ...(side === viewer ? [] : [...player.hand, ...player.units.filter((unit) => unit.faceDown).map((unit) => unit.card)]),
  ]);

const leaks = (live: Live, viewer: Side | null): string[] => {
  const game = live.session?.game;
  if (!game) return ["no game"];
  const message = view(live, viewer);
  const labels = (message.decision?.options ?? []).map((option) => option.label).join(" ");
  const secret = hiddenFrom(live, viewer).filter((card) => !labels.includes(short(game, card)));
  const uids = new Set(secret.map((card) => card.uid));
  const shown = message.state.players.flatMap((player) => [...player.deck, ...player.hand, ...player.retreat, ...player.void, ...player.units.flatMap((unit) => [unit.card, ...unit.attached])]);
  const offered = (message.decision?.options ?? []).flatMap((option) => option.uids ?? []);
  const text = JSON.stringify(message);
  return [
    ...shown.filter((card) => uids.has(card.uid)).map((card) => `card ${card.uid}`),
    ...offered.filter((uid) => uids.has(uid)).map((uid) => `option ${uid}`),
    ...(text.includes("seed") || text.includes("choices") || text.includes("rng") && message.state.rng !== 0 ? ["record"] : []),
    ...message.logs.filter((entry) => entry.side !== viewer && (entry.secretText !== undefined || entry.secretCards !== undefined || entry.miss)).map((entry) => `log ${entry.text}`),
    ...message.state.players.flatMap((player, side) => (side === viewer ? [] : player.hand.filter((card) => card.no !== "" && !labels.includes(short(game, card))).map(() => "hand"))),
    ...(viewer !== live.session?.decision?.side && message.decision ? ["decision"] : []),
  ];
};

describe("redaction", () => {
  it("hides the opponent's hand, both decks, face-down cards and secret logs for a whole game", () => {
    const found = [3, 11, 29].flatMap((seed) => {
      const seen: string[] = [];
      playOut(started(seed, [seed, seed + 1]), seeded(seed), (live) => {
        if (stepsOf(live) % 5 === 0 || stepsOf(live) < 20) seen.push(...leaks(live, 0), ...leaks(live, 1), ...leaks(live, null));
      });
      return seen;
    });
    expect([...new Set(found)]).toEqual([]);
  });

  it("keeps card counts and shows each player their own hand", () => {
    const live = started();
    const { players } = live.session?.game.state ?? { players: [] };
    const mine = view(live, 1).state.players;
    expect(mine.map((player) => [player.hand.length, player.deck.length])).toEqual(players.map((player) => [player.hand.length, player.deck.length]));
    expect(mine[1].hand.map((card) => card.no)).toEqual(players[1]?.hand.map((card) => card.no));
    expect(mine[0].hand.every((card) => card.no === "")).toBe(true);
  });

  it("gives a spectator no hand and no decision", () => {
    const message = view(started(), null);
    expect(message.state.players.flatMap((player) => [...player.hand, ...player.deck]).every((card) => card.no === "")).toBe(true);
    expect([message.me, message.decision, message.gameId]).toEqual([null, null, null]);
  });

  it("drops log card numbers that the public text does not name", () => {
    const game = started().session?.game;
    if (!game) throw new Error("no game");
    const no = expand(deckText(0))[0] ?? "";
    const entry = { turn: 1, side: 0 as const, tone: "info" as const, text: "Ana ambil kartu", cards: [no], secretText: "rahasia", secretCards: [no] };
    expect(publicLogs(game, [entry], 1)).toEqual([{ turn: 1, side: 0, tone: "info", text: "Ana ambil kartu", cards: [] }]);
    expect(publicLogs(game, [entry], 0)[0]?.secretText).toBe("rahasia");
  });

  it("does not carry fields the engine adds later", () => {
    const live = started();
    const state = live.session?.game.state;
    if (!state) throw new Error("no game");
    Object.assign(state, { later: "bocor" });
    Object.assign(state.players[0], { later: "bocor" });
    expect(JSON.stringify(view(live, 1))).not.toContain("bocor");
  });
});

describe("turns", () => {
  it("refuses the wrong player, an unknown option and a stale answer", () => {
    const live = started();
    const side = turnOf(live);
    const id = view(live, side).decision?.options[0]?.id ?? "";
    expect(answer(live, other(side), id, 0, START)).toBeNull();
    expect(answer(live, side, "menang", 0, START)).toBeNull();
    expect(answer(live, side, id, 1, START)).toBeNull();
    expect(stepsOf(live)).toBe(0);
    expect(answer(live, side, id, 0, START)?.room.record?.choices).toHaveLength(1);
  });

  it("seats the host and one guest only", () => {
    const { room } = started();
    expect([seatOf(room, host.userId), seatOf(room, guest.userId), seatOf(room, "google:9"), seatOf(room, null)]).toEqual([0, 1, null, null]);
    expect(joinRoom(room, { userId: "google:9", name: "Cici" }, { deckName: "x", deck: deckText(0) }, tableCards, seeded(1), START)).toBeNull();
    const empty = openRoom(CODE, host, { deckName: "x", deck: deckText(0) }, START);
    expect(joinRoom(empty, host, { deckName: "x", deck: deckText(0) }, tableCards, seeded(1), START)).toBeNull();
  });

  it("stores the deck in an order that says nothing about the list", () => {
    const deck = started().room.record?.setup.decks[0] ?? "";
    expect(expand(deck)).not.toEqual(expand(deckText(0)));
    expect(expand(deck).sort()).toEqual(expand(deckText(0)).sort());
  });

  it("resumes from the stored record", () => {
    const random = seeded(5);
    const live = Array.from({ length: 30 }).reduce<Live>((each) => playRandomly(each, random), started());
    const woken = wake(structuredClone(live.room), tableCards);
    expect(woken.session?.game.state).toEqual(live.session?.game.state);
    expect(view(woken, 0).decision).toEqual(view(live, 0).decision);
  });
});

describe("timer and forfeit", () => {
  it("prefers a pass-like option, otherwise the first", () => {
    const decision = (ids: string[]) => ({ side: 0 as const, kind: "action" as const, prompt: "", options: ids.map((id) => ({ id, label: id, hint: 0 })) });
    expect([defaultChoice(decision(["panggil:1", "selesai"])), defaultChoice(decision(["a", "b"]))]).toEqual(["selesai", "a"]);
  });

  it("plays the default when time runs out, not before", () => {
    const live = started();
    const decision = live.session?.decision;
    if (!decision) throw new Error("no decision");
    const expected = defaultChoice(decision);
    expect(stepsOf(tick(live, START + DECISION_MS - 1))).toBe(0);
    const next = tick(live, START + DECISION_MS);
    expect(next.room.record?.choices).toEqual([{ id: expected }]);
    expect(next.room.turnEndsAt).toBe(START + 2 * DECISION_MS);
  });

  it("adds up time away and forfeits at the limit", () => {
    const live = started();
    const gone = notePresence(live.room, [START, null], START);
    expect(gone.guest?.awaySince).toBe(START);
    const back = notePresence(gone, [START + 60_000, START + 60_000], START + 60_000);
    expect([back.guest?.awaySince, back.guest?.awayMs]).toEqual([null, 60_000]);
    const again = notePresence(back, [START + 100_000, null], START + 100_000);
    const end = START + 100_000 + AWAY_LIMIT_MS - 60_000;
    expect(again.guest && awayTotal(again.guest, end)).toBe(AWAY_LIMIT_MS);
    const waiting = { ...live, room: { ...again, turnEndsAt: end + 1 } };
    expect(nextAlarm(waiting.room, START)).toBe(end);
    expect(tick(waiting, end - 1).room.ending).toBeNull();
    expect(tick(waiting, end).room.ending).toEqual({ winner: 0, reason: "Budi kelamaan keputus" });
  });

  it("counts a silent socket as away", () => {
    const { room } = started();
    const now = START + STALE_MS;
    expect(notePresence(room, [now, START], now).guest?.awaySince).toBe(START);
  });

  it("lets a player give up once", () => {
    const ended = giveUp(started(), 0, "nyerah", START);
    expect(ended.room.ending).toEqual({ winner: 1, reason: "Ana nyerah" });
    expect(giveUp(ended, 1, "nyerah", START)).toBe(ended);
    expect(view(ended, 0).decision).toBeNull();
  });

  it("expires a room that never starts, and a finished one a day later", () => {
    const empty = openRoom(CODE, host, { deckName: "x", deck: deckText(0) }, START);
    expect([isExpired(empty, START + ROOM_LIFE_MS - 1), isExpired(empty, START + ROOM_LIFE_MS), nextAlarm(empty, START)]).toEqual([false, true, START + ROOM_LIFE_MS]);
    expect(isExpired(started().room, START + 2 * ROOM_LIFE_MS)).toBe(false);
    const ended = markSaved(markSaved(giveUp(started(), 0, "nyerah", START).room, 0), 1);
    expect([nextAlarm(ended, START), isExpired(ended, START + ROOM_LIFE_MS)]).toEqual([START + ROOM_LIFE_MS, true]);
  });
});

describe("a full game", () => {
  it("ends with a winner and saves one replayable game per player", () => {
    const ended = [2, 4, 6].map((seed) => playOut(started(seed), seeded(seed))).find((live) => live.room.ending?.winner !== null);
    if (!ended?.room.ending) throw new Error("no game had a winner");
    const { winner } = ended.room.ending;
    const games = ([0, 1] as const).map((side) => savedGameFor(ended, side));
    expect(games.map((game) => savedGameSchema.safeParse(game).success)).toEqual([true, true]);
    expect(games.map((game) => game?.outcome)).toEqual(winner === 0 ? ["win", "loss"] : ["loss", "win"]);
    expect(games.map((game) => [game?.myDeck, game?.record.seat])).toEqual([["Deck Ana", 0], ["Deck Budi", 1]]);
    expect([games[0]?.myPoints, games[0]?.foePoints]).toEqual([games[1]?.foePoints, games[1]?.myPoints]);
    expect(games[0]?.wentFirst).toBe(!games[1]?.wentFirst);
    const record = ended.room.record;
    expect(record && replay(record, tableCards).game.state.winner).toBe(winner);
    expect([view(ended, 1).gameId, view(ended, null).gameId]).toEqual([CODE, null]);
  });
});

describe("messages and decks", () => {
  it("rejects malformed messages", () => {
    const tries = [{ type: "choose", id: "a" }, { type: "choose", id: "a", at: -1 }, { type: "join", deckName: "x", deck: "<b>" }, { type: "undo" }, null];
    expect(tries.map((message) => clientMessageSchema.safeParse(message).success)).toEqual([false, false, false, false, false]);
  });

  it("accepts sample decks and refuses unknown or illegal ones", () => {
    const first = expand(deckText(0))[0] ?? "";
    expect(DECKS.map((deck) => deckRefusal(deck.cards, catalogCards, tableCards))).toEqual(DECKS.map(() => null));
    expect(deckRefusal("ZZ99-999x50", catalogCards, tableCards)).toContain("nggak dikenal");
    expect(deckRefusal(`${first}x50`, catalogCards, tableCards)).toContain("belum sah");
  });

  it("makes codes that match the route", () => {
    expect(Array.from({ length: 50 }, newRoomCode).every((code) => roomCodePattern.test(code))).toBe(true);
  });
});

describe("room routes", () => {
  const memoryKv = (): KVNamespace => {
    const values = new Map<string, string>();
    return {
      get: async (key: string, type?: string) => {
        const value = values.get(key);
        return value === undefined ? null : type === "json" ? JSON.parse(value) : value;
      },
      put: async (key: string, value: string) => void values.set(key, value),
      delete: async (key: string) => void values.delete(key),
    } as unknown as KVNamespace;
  };
  const setUp = async (allowed = true) => {
    const sent: { url: string; init: RequestInit }[] = [];
    const ROOMS = {
      getByName: () => ({ fetch: async (url: string, init: RequestInit) => (sent.push({ url, init }), new Response(null, { status: 201 })) }),
    } as unknown as DurableObjectNamespace;
    const limiter = { limit: async () => ({ success: allowed }) };
    const environment = { OAUTH_KV: memoryKv(), REGISTER_LIMITER: limiter, USER_LIMITER: limiter, ROOMS } as unknown as Environment;
    const cookie = (await startSession(environment.OAUTH_KV, host)).split(";")[0] ?? "";
    const call = async (path: string, init: RequestInit = {}): Promise<number | undefined> => (await handleWeb(new Request(`https://site.test${path}`, init), environment))?.status;
    return { sent, cookie, call };
  };
  const origin = "https://site.test";
  const pick = JSON.stringify({ deckName: "Deck Ana", deck: deckText(0) });

  it("creates a room only for a signed-in player on this site with a supported deck", async () => {
    const { call, cookie, sent } = await setUp();
    const post = (headers: Record<string, string>, body = pick) => call("/api/rooms", { method: "POST", headers, body });
    expect(await post({ cookie, origin: "https://evil.test" })).toBe(403);
    expect(await post({ cookie })).toBe(403);
    expect(await post({ origin })).toBe(401);
    expect(await post({ cookie, origin }, "{}")).toBe(400);
    expect(await post({ cookie, origin }, JSON.stringify({ deckName: "x", deck: "ZZ99-999x50" }))).toBe(400);
    expect(sent).toHaveLength(0);
    expect(await post({ cookie, origin })).toBe(201);
  });

  it("limits how often rooms are made", async () => {
    const { call, cookie } = await setUp(false);
    expect(await call("/api/rooms", { method: "POST", headers: { cookie, origin }, body: pick })).toBe(429);
  });

  it("checks the socket upgrade and never trusts a member header from the client", async () => {
    const { call, sent } = await setUp();
    const enter = (headers: Record<string, string>, code = CODE) => call(`/api/rooms/${code}`, { headers });
    expect(await enter({ origin })).toBe(405);
    expect(await enter({ upgrade: "websocket" })).toBe(403);
    expect(await enter({ upgrade: "websocket", origin: "https://evil.test" })).toBe(403);
    expect(await enter({ upgrade: "websocket", origin }, "pendek")).toBe(404);
    expect(sent).toHaveLength(0);
    await enter({ upgrade: "websocket", origin, "x-room-member": "palsu" });
    expect(sent.map(({ init }) => init.headers)).toEqual([{ Upgrade: "websocket" }]);
  });
});
