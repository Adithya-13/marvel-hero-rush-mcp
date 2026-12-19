import type { Environment } from "../environment.js";
import { isWithinLimit, tooManyRequests } from "../limits.js";
import { catalogCards, tableCards } from "../room/catalog.js";
import { deckRefusal } from "../room/deck.js";
import { deckPickSchema, roomCodePattern } from "../room/schema.js";
import { memberHeader, newRoomCode } from "../room/wire.js";
import { isSameOrigin, json } from "./http.js";
import { readSession } from "./session.js";

const openRoom = async (request: Request, environment: Environment): Promise<Response> => {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!isSameOrigin(request)) return json({ error: "Forbidden" }, 403);
  const member = await readSession(environment.OAUTH_KV, request);
  if (!member) return json({ error: "Masuk dulu." }, 401);
  if (!(await isWithinLimit(environment.REGISTER_LIMITER, `room:${member.userId}`))) return tooManyRequests();
  const pick = deckPickSchema.safeParse(await request.json().catch(() => null));
  if (!pick.success) return json({ error: "Data deck nggak valid." }, 400);
  const refusal = deckRefusal(pick.data.deck, catalogCards, tableCards);
  if (refusal !== null) return json({ error: refusal }, 400);
  const code = newRoomCode();
  const opened = await environment.ROOMS.getByName(code).fetch("https://room/", { method: "POST", body: JSON.stringify({ code, member, pick: pick.data }) });
  return opened.ok ? json({ code }, 201) : json({ error: "Ruangnya gagal dibikin. Coba lagi." }, 500);
};

const enterRoom = async (request: Request, environment: Environment, code: string): Promise<Response> => {
  if (request.method !== "GET" || request.headers.get("upgrade")?.toLowerCase() !== "websocket") return json({ error: "Method not allowed" }, 405);
  if (!isSameOrigin(request)) return json({ error: "Forbidden" }, 403);
  if (!roomCodePattern.test(code)) return json({ error: "Not found" }, 404);
  const member = await readSession(environment.OAUTH_KV, request);
  const visitor = member?.userId ?? request.headers.get("cf-connecting-ip") ?? "unknown";
  if (!(await isWithinLimit(environment.USER_LIMITER, `room:${visitor}`))) return tooManyRequests();
  const headers = { Upgrade: "websocket", ...(member ? { [memberHeader]: encodeURIComponent(JSON.stringify(member)) } : {}) };
  return (await environment.ROOMS.getByName(code).fetch("https://room/", { headers })) as unknown as Response;
};

export const handleRooms = (request: Request, environment: Environment, code: string | null): Promise<Response> =>
  code === null ? openRoom(request, environment) : enterRoom(request, environment, code);
