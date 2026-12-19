import { z } from "zod";
import { cardListSchema } from "../deck/schema.js";
import type { Environment } from "../environment.js";
import { deleteDeck, listDecks, replaceDeck } from "../store/d1.js";
import { knownCards } from "./collection.js";
import { isSameOrigin, json } from "./http.js";
import { openStore } from "./store.js";

const maxDecks = 100;

const saveSchema = z.object({
  previousName: z.string().max(100).nullable(),
  deck: cardListSchema.extend({ name: z.string().trim().min(1).max(100) }),
});

const sameName = (left: string, right: string): boolean => left.toLowerCase() === right.toLowerCase();

export const handleDecks = async (request: Request, environment: Environment, name: string | null): Promise<Response> => {
  const store = await openStore(request, environment);
  if (store instanceof Response) return store;
  if (request.method === "GET" && name === null) return json({ decks: await listDecks(store) });
  if (!isSameOrigin(request)) return json({ error: "Forbidden" }, 403);
  if (request.method === "DELETE" && name !== null) {
    await deleteDeck(store, name);
    return json({ ok: true });
  }
  if (request.method !== "PUT" || name !== null) return json({ error: "Method not allowed" }, 405);
  const save = saveSchema.safeParse(await request.json().catch(() => null));
  if (!save.success) return json({ error: "Data deck nggak valid." }, 400);
  const { previousName, deck } = save.data;
  const cardNumbers = deck.entries.map(({ cardNo }) => cardNo);
  const unknown = cardNumbers.filter((cardNo) => !knownCards.has(cardNo));
  if (unknown.length > 0) return json({ error: "Ada nomor kartu yang nggak dikenal.", unknown }, 400);
  if (new Set(cardNumbers).size !== cardNumbers.length) return json({ error: "Ada kartu yang dobel di daftar." }, 400);
  const others = (await listDecks(store)).filter((saved) => previousName === null || saved.name !== previousName);
  if (others.some((saved) => sameName(saved.name, deck.name))) return json({ error: "Nama deck itu udah dipakai." }, 409);
  if (previousName === null && others.length >= maxDecks) return json({ error: `Maksimal ${maxDecks} deck.` }, 400);
  await replaceDeck(store, previousName, deck);
  return json({ ok: true });
};
