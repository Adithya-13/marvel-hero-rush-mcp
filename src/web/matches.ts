import { z } from "zod";
import type { Environment } from "../environment.js";
import { results } from "../match/schema.js";
import { addMatch, deleteMatch, listMatches } from "../store/d1.js";
import { isSameOrigin, json } from "./http.js";
import { openStore } from "./store.js";

const deckName = z.string().trim().min(1).max(100);

const newMatchSchema = z.object({
  playedOn: z.iso.date(),
  deckName,
  opponentDeck: deckName,
  wentFirst: z.boolean(),
  result: z.enum(results),
  notes: z.string().trim().max(500),
});

export type NewMatch = z.infer<typeof newMatchSchema>;

export const handleMatches = async (request: Request, environment: Environment, id: string | null): Promise<Response> => {
  const store = await openStore(request, environment);
  if (store instanceof Response) return store;
  if (request.method === "GET" && id === null) return json({ matches: await listMatches(store) });
  if (!isSameOrigin(request)) return json({ error: "Forbidden" }, 403);
  if (request.method === "DELETE" && id !== null) {
    if (!/^\d{1,15}$/.test(id)) return json({ error: "Match itu nggak ketemu." }, 404);
    await deleteMatch(store, Number(id));
    return json({ ok: true });
  }
  if (request.method !== "POST" || id !== null) return json({ error: "Method not allowed" }, 405);
  const match = newMatchSchema.safeParse(await request.json().catch(() => null));
  if (!match.success) return json({ error: "Data match nggak valid." }, 400);
  await addMatch(store, { ...match.data, keyMistake: "none", stuckCards: [] });
  return json({ ok: true }, 201);
};
