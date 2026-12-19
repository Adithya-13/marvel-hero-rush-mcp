import { z } from "zod";
import { deckTextSchema } from "../game/schema.js";
import type { Decision, LogEntry, Side, State } from "../sim/model.js";
import type { Clash, Strike } from "./clash.js";

export const roomCodePattern = /^[a-z2-7]{20}$/;

export const deckPickSchema = z.object({ deckName: z.string().trim().min(1).max(100), deck: deckTextSchema });
export type DeckPick = z.infer<typeof deckPickSchema>;

export const clientMessageSchema = z.discriminatedUnion("type", [
  deckPickSchema.extend({ type: z.literal("join") }),
  z.object({ type: z.literal("choose"), id: z.string().min(1).max(80), at: z.number().int().min(0).max(5000) }),
  z.object({ type: z.literal("surrender") }),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

export const maxMessageBytes = 4000;

export type Ending = { winner: Side | null; reason: string };
export type TableMessage = {
  type: "table";
  me: Side | null;
  names: [string, string];
  state: State;
  decision: Decision | null;
  waiting: Side | null;
  at: number;
  timeLeft: number | null;
  away: [number | null, number | null];
  logs: LogEntry[];
  fresh: boolean;
  strike: Strike | null;
  clash: Clash | null;
  ending: Ending | null;
  gameId: string | null;
};
export type LobbyMessage = { type: "lobby"; me: Side | null; host: string; signedIn: boolean };
export type ServerMessage = TableMessage | LobbyMessage | { type: "denied"; text: string } | { type: "gone"; text: string };
