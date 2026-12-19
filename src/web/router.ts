import type { Environment } from "../environment.js";
import { isWithinLimit, tooManyRequests } from "../limits.js";
import { isAllowedLocalRequest } from "../mcp/access.js";
import { handleCollection } from "./collection.js";
import { handleDecks } from "./decks.js";
import { handleGames } from "./games.js";
import { isSameOrigin, json } from "./http.js";
import { beginLogin, finishLogin, isPendingLogin, signedIn } from "./login.js";
import { handleMatches } from "./matches.js";
import { isProviderId, providerFor, providerIds } from "./providers.js";
import { handleRooms } from "./rooms.js";
import { endSession, readSession } from "./session.js";

const describeAccount = async (request: Request, environment: Environment): Promise<Response> => {
  const session = await readSession(environment.OAUTH_KV, request);
  return json({
    user: session ? { name: session.name } : null,
    providers: [
      ...providerIds.filter((id) => providerFor(environment, id) !== null),
      ...(environment.ALLOW_UNAUTHENTICATED === "true" ? ["dev"] : []),
    ],
  });
};

const login = async (request: Request, environment: Environment, step: "begin" | "finish", name: string): Promise<Response> => {
  const visitor = request.headers.get("cf-connecting-ip") ?? "unknown";
  if (!(await isWithinLimit(environment.REGISTER_LIMITER, `login:${visitor}`))) return tooManyRequests();
  if (name === "dev" && step === "begin" && isAllowedLocalRequest(request, environment.ALLOW_UNAUTHENTICATED)) {
    return signedIn(environment, { userId: "local", name: "Pemain lokal" });
  }
  const provider = isProviderId(name) ? providerFor(environment, name) : null;
  if (!provider || !isProviderId(name)) return json({ error: "Cara masuk ini belum tersedia." }, 404);
  return step === "begin" ? beginLogin(environment, name, provider) : finishLogin(request, environment, name, provider);
};

export const handleWeb = async (request: Request, environment: Environment): Promise<Response | null> => {
  const { pathname } = new URL(request.url);
  const [, first, second, third, ...rest] = pathname.split("/");
  if (first === "api" && second === "me" && !third) {
    return request.method === "GET" ? describeAccount(request, environment) : json({ error: "Method not allowed" }, 405);
  }
  if (first === "api" && second === "collection" && !third) return handleCollection(request, environment);
  if (first === "api" && second === "decks" && rest.length === 0) {
    return handleDecks(request, environment, third ? decodeURIComponent(third) : null);
  }
  if (first === "api" && second === "games" && rest.length === 0) {
    return handleGames(request, environment, third ? decodeURIComponent(third) : null);
  }
  if (first === "api" && second === "matches" && rest.length === 0) {
    return handleMatches(request, environment, third || null);
  }
  if (first === "api" && second === "rooms" && rest.length === 0) return handleRooms(request, environment, third || null);
  if (first === "logout" && !second) {
    if (request.method !== "POST" || !isSameOrigin(request)) return json({ error: "Forbidden" }, 403);
    const cleared = await endSession(environment.OAUTH_KV, request);
    return new Response(null, { status: 204, headers: { "Set-Cookie": cleared } });
  }
  if (request.method !== "GET") return first === "api" ? json({ error: "Not found" }, 404) : null;
  if (first === "login" && second && !third) return login(request, environment, "begin", second);
  if (pathname === "/callback" && isPendingLogin(request)) return login(request, environment, "finish", "github");
  if (first === "callback" && second === "web" && third && rest.length === 0) return login(request, environment, "finish", third);
  return first === "api" ? json({ error: "Not found" }, 404) : null;
};
