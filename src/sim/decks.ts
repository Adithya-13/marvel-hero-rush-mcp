import { type Cards, type CardDef } from "./model.js";

export type DeckList = { id: string; name: string; short: string; note: string; cards: string };

export const DECKS: readonly DeckList[] = [
  {
    id: "biru-ungu",
    name: "Biru-Ungu Kontrol",
    short: "Biru-Ungu",
    note: "Kontrol, ngatur posisi lawan",
    cards: "SD03-016x2 SD03-015x3 BP01-077x1 SD03-011x3 SD03-013x3 SD03-014x3 BP01-066x2 SD03-012x3 SD03-006x2 SD03-008x2 SD03-001x1 BP01-090x3 BP01-082x2 SD03-002x2 BP01-088x3 BP01-063x1 SD06-008x3 SD06-014x3 SD06-017x1 SD06-004x1 SD06-001x1 BP02-086x1 BP02-095x1 BP02-096x1 BP02-098x1 BP02-100x1",
  },
  {
    id: "doom",
    name: "Doom Ungu-Hijau",
    short: "Doom",
    note: "Doctor Doom dan pasukan robotnya",
    cards: "BP02-071x3 BP02-032x3 BP02-036x3 BP02-076x3 BP02-081x3 BP02-082x2 BP02-083x2 BP02-090x3 BP02-091x2 BP02-092x3 BP02-093x3 BP02-077x1 PB02-012x3 PB02-015x3 SD06-012x3 SD06-011x3 SD06-017x2 SD06-008x3 SD06-016x2",
  },
];

export const expand = (list: string): string[] =>
  list.split(/\s+/).flatMap((entry) => {
    const [no, count] = entry.split("x");
    return no ? Array.from({ length: Number(count) }, () => no) : [];
  });

export const deckProblems = (cards: Cards, list: string[]): string[] => {
  const defs = list.flatMap((no): CardDef[] => {
    const found = cards.get(no);
    return found ? [found] : [];
  });
  const counts = new Map<string, number>();
  defs.forEach((d) => counts.set(d.name, (counts.get(d.name) ?? 0) + 1));
  return [
    ...(list.length === 50 ? [] : [`Jumlah kartu ${list.length}, harusnya 50`]),
    ...(defs.length === list.length ? [] : ["Ada nomor kartu yang nggak dikenal"]),
    ...(new Set(defs.map((d) => d.color)).size <= 2 ? [] : ["Lebih dari 2 warna"]),
    ...[...counts].filter(([, n]) => n > 3).map(([name, n]) => `${name} ada ${n}, maksimal 3`),
  ];
};
export const deckById = (id: string): DeckList => {
  const found = DECKS.find((d) => d.id === id);
  if (!found) throw new Error(`Deck ${id} tidak ada`);
  return found;
};
