import { z } from "zod";
import { deckPickSchema, roomCodePattern } from "./schema.js";

export const memberSchema = z.object({ userId: z.string().min(1), name: z.string() });
export const createSchema = z.object({ code: z.string().regex(roomCodePattern), member: memberSchema, pick: deckPickSchema });
export const memberHeader = "x-room-member";

const letters = "abcdefghijklmnopqrstuvwxyz234567";
export const newRoomCode = (): string => [...crypto.getRandomValues(new Uint8Array(20))].map((byte) => letters[byte & 31]).join("");
