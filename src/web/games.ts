import type { Environment } from "../environment.js";
import { cardNumbersIn, savedGameSchema } from "../game/schema.js";
import { deleteGame, findGame, listGames, saveGame } from "../store/d1.js";
import { knownCards } from "./collection.js";
import { isSameOrigin, json } from "./http.js";
import { openStore } from "./store.js";

const maxBytes = 200_000;

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

export const handleGames = async (request: Request, environment: Environment, id: string | null): Promise<Response> => {
  const store = await openStore(request, environment);
  if (store instanceof Response) return store;
  if (request.method === "GET" && id === null) return json({ games: await listGames(store) });
  if (request.method === "GET" && id !== null) {
    const game = await findGame(store, id);
    return game ? json({ game }) : json({ error: "Game itu nggak ketemu." }, 404);
  }
  if (!isSameOrigin(request)) return json({ error: "Forbidden" }, 403);
  if (request.method === "DELETE" && id !== null) {
    await deleteGame(store, id);
    return json({ ok: true });
  }
  if (request.method !== "PUT" || id !== null) return json({ error: "Method not allowed" }, 405);
  const body = await request.text();
  if (body.length > maxBytes) return json({ error: "Catatan game kegedean." }, 413);
  const game = savedGameSchema.safeParse(parsed(body));
  if (!game.success) return json({ error: "Data game nggak valid." }, 400);
  const unknown = game.data.record.setup.decks.flatMap(cardNumbersIn).filter((cardNo) => !knownCards.has(cardNo));
  if (unknown.length > 0) return json({ error: "Ada nomor kartu yang nggak dikenal.", unknown: [...new Set(unknown)] }, 400);
  await saveGame(store, game.data);
  return json({ ok: true });
};
