import { parseCardList } from "../collection/parse.js";
import { cardListSchema, type CardList } from "./schema.js";

export const deckAsText = ({ entries }: CardList): string => entries.map(({ cardNo, count }) => `${count} ${cardNo}`).join("\n");

export const entriesFromText = (text: string): { entries: CardList["entries"]; unread: string[] } => {
  const { entries, unread } = parseCardList(text);
  return { entries: entries.map(({ cardNo, quantity }) => ({ cardNo, count: quantity })), unread };
};

const toBase64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

const fromBase64Url = (code: string): Uint8Array =>
  Uint8Array.from(atob(code.replaceAll("-", "+").replaceAll("_", "/")), (character) => character.charCodeAt(0));

export const encodeDeck = (list: CardList): string => toBase64Url(new TextEncoder().encode(`${list.name}\n${deckAsText(list)}`));

export const decodeDeck = (code: string): CardList | null => {
  try {
    const [name = "", ...lines] = new TextDecoder("utf-8", { fatal: true }).decode(fromBase64Url(code)).split("\n");
    const { entries, unread } = entriesFromText(lines.join("\n"));
    const parsed = cardListSchema.safeParse({ name, entries });
    return parsed.success && unread.length === 0 ? parsed.data : null;
  } catch {
    return null;
  }
};
