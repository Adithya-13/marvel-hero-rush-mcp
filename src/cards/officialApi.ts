import { rawPageSchema, type Language, type RawCard } from "./schema.js";

const endpoint = "https://server.marvelherorush.com/marvel/card/list";
const pageSize = 200;

const fetchPage = async (language: Language, page: number) => {
  const url = `${endpoint}?language=${language}&page=${page}&page_size=${pageSize}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Card list ${language} page ${page}: HTTP ${response.status}`);
  return rawPageSchema.parse(await response.json());
};

export const fetchAllCards = async (language: Language): Promise<RawCard[]> => {
  const first = await fetchPage(language, 1);
  const cards = [...first.list];
  for (let page = 2; cards.length < first.total; page += 1) {
    const next = await fetchPage(language, page);
    if (next.list.length === 0) break;
    cards.push(...next.list);
  }
  if (cards.length !== first.total) {
    throw new Error(`Card list ${language}: expected ${first.total}, received ${cards.length}`);
  }
  return cards;
};
