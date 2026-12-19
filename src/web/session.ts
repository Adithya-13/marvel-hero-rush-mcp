import type { KVNamespace } from "@cloudflare/workers-types";
import { z } from "zod";
import { readCookie, setCookie } from "./cookies.js";

const sessionSchema = z.object({ userId: z.string().min(1), name: z.string() });
export type Session = z.infer<typeof sessionSchema>;

const cookieName = "mhr_session";
const lifetimeSeconds = 60 * 60 * 24 * 30;

export const randomToken = (): string => `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll("-", "");

const storageKey = async (token: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `web:session:${hex}`;
};

export const startSession = async (kv: KVNamespace, session: Session): Promise<string> => {
  const token = randomToken();
  await kv.put(await storageKey(token), JSON.stringify(session), { expirationTtl: lifetimeSeconds });
  return setCookie(cookieName, token, lifetimeSeconds);
};

export const readSession = async (kv: KVNamespace, request: Request): Promise<Session | null> => {
  const token = readCookie(request, cookieName);
  if (!token) return null;
  const parsed = sessionSchema.safeParse(await kv.get(await storageKey(token), "json"));
  return parsed.success ? parsed.data : null;
};

export const endSession = async (kv: KVNamespace, request: Request): Promise<string> => {
  const token = readCookie(request, cookieName);
  if (token) await kv.delete(await storageKey(token));
  return setCookie(cookieName, "", 0);
};
