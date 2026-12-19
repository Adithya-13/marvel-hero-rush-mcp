import { z } from "zod";
import catalog from "../../data/cards.json" with { type: "json" };
import type { Environment } from "../environment.js";
import { listCollection, setCollection } from "../store/d1.js";
import { isSameOrigin, json } from "./http.js";
import { openStore } from "./store.js";

export const knownCards = new Set((catalog as { cardNo: string }[]).map((card) => card.cardNo));

const updateSchema = z.object({
  items: z
    .array(z.object({ cardNo: z.string(), quantity: z.number().int().min(0).max(99) }))
    .min(1)
    .max(600),
});

export const handleCollection = async (request: Request, environment: Environment): Promise<Response> => {
  const store = await openStore(request, environment);
  if (store instanceof Response) return store;
  if (request.method === "GET") return json({ cards: await listCollection(store) });
  if (request.method !== "PUT") return json({ error: "Method not allowed" }, 405);
  if (!isSameOrigin(request)) return json({ error: "Forbidden" }, 403);
  const update = updateSchema.safeParse(await request.json().catch(() => null));
  if (!update.success) return json({ error: "Data koleksi nggak valid." }, 400);
  const unknown = update.data.items.filter(({ cardNo }) => !knownCards.has(cardNo)).map(({ cardNo }) => cardNo);
  if (unknown.length > 0) return json({ error: "Ada nomor kartu yang nggak dikenal.", unknown }, 400);
  await setCollection(store, update.data.items);
  return json({ ok: true });
};
