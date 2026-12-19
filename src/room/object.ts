import type { DurableObjectState, WebSocket, WebSocketRequestResponsePair as ResponsePair } from "@cloudflare/workers-types";
import { z } from "zod";
import type { Environment } from "../environment.js";
import type { LogEntry, Side } from "../sim/model.js";
import { saveGame } from "../store/d1.js";
import { catalogCards, tableCards } from "./catalog.js";
import { deckRefusal } from "./deck.js";
import { answer, giveUp, isExpired, joinRoom, lobbyFor, markSaved, nextAlarm, notePresence, openRoom, savedGameFor, seatOf, tableFor, tick, wake, type Live, type Member, type Room } from "./room.js";
import { clientMessageSchema, maxMessageBytes, type ClientMessage, type ServerMessage } from "./schema.js";
import { createSchema, memberHeader, memberSchema } from "./wire.js";

declare const WebSocketPair: new () => { 0: WebSocket; 1: WebSocket };
declare const WebSocketRequestResponsePair: new (request: string, response: string) => ResponsePair;

const ROOM_KEY = "room";
const MAX_SOCKETS = 30;
const MAX_REFUSALS = 30;
const GONE = "Ruang ini udah nggak ada. Minta link baru ke temen lu.";

const visitorSchema = z.object({ member: memberSchema.nullable(), at: z.number(), refused: z.number() });
type Visitor = z.infer<typeof visitorSchema>;

const visitorOf = (socket: WebSocket): Visitor => visitorSchema.catch({ member: null, at: 0, refused: 0 }).parse(socket.deserializeAttachment());
const random = (below: number): number => Math.floor(((crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32) * below);
const tell = (socket: WebSocket, message: ServerMessage): void => {
  try {
    socket.send(JSON.stringify(message));
  } catch {
    return;
  }
};
const hangUp = (socket: WebSocket, code: number, reason: string): void => {
  try {
    socket.close(code, reason);
  } catch {
    return;
  }
};
const parsed = (text: string): ClientMessage | null => {
  try {
    const message = clientMessageSchema.safeParse(JSON.parse(text));
    return message.success ? message.data : null;
  } catch {
    return null;
  }
};
const memberFrom = (request: Request): Member | null => {
  const header = request.headers.get(memberHeader);
  return header === null ? null : memberSchema.parse(JSON.parse(decodeURIComponent(header)));
};
const revived = (room: Room): Live | null => {
  try {
    return wake(room, tableCards);
  } catch {
    return null;
  }
};

export class GameRoom {
  private live: Live | null = null;

  constructor(
    private readonly state: DurableObjectState,
    private readonly environment: Environment,
  ) {
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    void state.blockConcurrencyWhile(async () => {
      const room = await state.storage.get<Room>(ROOM_KEY);
      this.live = room ? revived(room) : null;
      if (room && !this.live) await this.clear();
    });
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method === "POST") return this.create(await request.json());
    if (request.headers.get("Upgrade") !== "websocket") return new Response(null, { status: 426 });
    return this.welcome(memberFrom(request));
  }

  async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const message = typeof data === "string" && data.length <= maxMessageBytes ? parsed(data) : null;
    if (!message) return hangUp(socket, 1008, "Pesan nggak valid");
    const now = Date.now();
    const visitor = { ...visitorOf(socket), at: now };
    socket.serializeAttachment(visitor);
    const { live } = this;
    if (!live) return this.dismiss(socket);
    if (message.type === "join") return this.join(socket, visitor, message, now);
    const side = seatOf(live.room, visitor.member?.userId ?? null);
    const seen = live.logs.length;
    const next = side === null ? null : message.type === "surrender" ? giveUp(live, side, "nyerah", now) : answer(live, side, message.id, message.at, now);
    if (!next) return this.refuse(socket, visitor, now);
    if (next !== live) await this.commit(next, seen, now);
  }

  async webSocketClose(socket: WebSocket): Promise<void> {
    hangUp(socket, 1000, "");
    await this.checkPresence(Date.now(), socket);
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    await this.checkPresence(Date.now(), socket);
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    const { live } = this;
    if (!live || isExpired(live.room, now)) return this.clear();
    const present = { ...live, room: notePresence(live.room, this.lastSeen(), now) };
    const seen = present.logs.length;
    const next = tick(present, now);
    await this.commit(next, seen, now, next !== present || present.room !== live.room);
  }

  private async create(body: unknown): Promise<Response> {
    const order = createSchema.safeParse(body);
    if (!order.success || this.live) return new Response(null, { status: 409 });
    const now = Date.now();
    await this.keep(wake(openRoom(order.data.code, order.data.member, order.data.pick, now), tableCards), now);
    return new Response(null, { status: 201 });
  }

  private async welcome(member: Member | null): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    const now = Date.now();
    const seated = this.live !== null && seatOf(this.live.room, member?.userId ?? null) !== null;
    const full = !seated && this.state.getWebSockets().length >= MAX_SOCKETS;
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ member, at: now, refused: 0 } satisfies Visitor);
    if (!this.live) this.dismiss(server);
    else if (full) this.dismiss(server, "Penontonnya udah penuh. Coba lagi nanti.");
    else {
      this.show(server, this.live, this.live.logs, true, now);
      await this.checkPresence(now);
    }
    return new Response(null, { status: 101, webSocket: client } as unknown as ResponseInit);
  }

  private async join(socket: WebSocket, visitor: Visitor, { deckName, deck }: Extract<ClientMessage, { type: "join" }>, now: number): Promise<void> {
    if (!this.live || !visitor.member) return this.refuse(socket, visitor, now);
    const refusal = deckRefusal(deck, catalogCards, tableCards);
    if (refusal !== null) return tell(socket, { type: "denied", text: refusal });
    const next = joinRoom(this.live.room, visitor.member, { deckName, deck }, tableCards, random, now);
    if (!next) return this.refuse(socket, visitor, now);
    this.live = next;
    await this.commit({ ...next, room: notePresence(next.room, this.lastSeen(), now) }, 0, now, true, true);
  }

  private async commit(next: Live, seen: number, now: number, spread = true, fresh = false): Promise<void> {
    await this.keep(next, now);
    if (spread) this.spread(next, next.logs.slice(seen), fresh, now);
    if (next.room.ending) await this.archive();
  }

  private async keep(next: Live, now: number): Promise<void> {
    this.live = next;
    await Promise.all([this.state.storage.put(ROOM_KEY, next.room), this.state.storage.setAlarm(nextAlarm(next.room, now))]);
  }

  private async archive(): Promise<void> {
    for (const side of [0, 1] as const satisfies readonly Side[]) {
      const { live } = this;
      const seat = side === 0 ? live?.room.host : live?.room.guest;
      const game = live && savedGameFor(live, side);
      if (!seat || seat.saved || !game) continue;
      try {
        await saveGame({ db: this.environment.DB, userId: seat.userId }, game);
        if (this.live) await this.keep({ ...this.live, room: markSaved(this.live.room, side) }, Date.now());
      } catch (reason) {
        console.error("room archive failed", reason instanceof Error ? reason.message : "unknown");
      }
    }
  }

  private lastSeen(leaving?: WebSocket): [number | null, number | null] {
    const seen: [number | null, number | null] = [null, null];
    for (const socket of this.state.getWebSockets()) {
      if (socket === leaving || !this.live) continue;
      const { member, at } = visitorOf(socket);
      const side = seatOf(this.live.room, member?.userId ?? null);
      if (side !== null) seen[side] = Math.max(seen[side] ?? 0, at, this.state.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0);
    }
    return seen;
  }

  private async checkPresence(now: number, leaving?: WebSocket): Promise<void> {
    if (!this.live) return;
    const room = notePresence(this.live.room, this.lastSeen(leaving), now);
    if (room !== this.live.room) await this.commit({ ...this.live, room }, this.live.logs.length, now);
  }

  private show(socket: WebSocket, live: Live, logs: readonly LogEntry[], fresh: boolean, now: number): void {
    const { member } = visitorOf(socket);
    const viewer = seatOf(live.room, member?.userId ?? null);
    tell(socket, tableFor(live, viewer, logs, fresh, now) ?? lobbyFor(live.room, viewer, member !== null));
  }

  private spread(live: Live, logs: readonly LogEntry[], fresh: boolean, now: number): void {
    this.state.getWebSockets().forEach((socket) => this.show(socket, live, logs, fresh, now));
  }

  private refuse(socket: WebSocket, visitor: Visitor, now: number): void {
    const refused = visitor.refused + 1;
    if (refused > MAX_REFUSALS) return hangUp(socket, 1008, "Kebanyakan pesan yang salah");
    socket.serializeAttachment({ ...visitor, refused } satisfies Visitor);
    if (this.live) this.show(socket, this.live, this.live.logs, true, now);
  }

  private dismiss(socket: WebSocket, text = GONE): void {
    tell(socket, { type: "gone", text });
    hangUp(socket, 1000, "");
  }

  private async clear(): Promise<void> {
    this.live = null;
    this.state.getWebSockets().forEach((socket) => this.dismiss(socket));
    await this.state.storage.deleteAlarm();
    await this.state.storage.deleteAll();
  }
}
