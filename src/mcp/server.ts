import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Card } from "../cards/schema.js";
import { matchesFilter, searchCards, unknownCardNumbers } from "../catalog/search.js";
import { deckRules, deckStats, displayName, resolveDeck, totalCount, validateDeck } from "../deck/analyze.js";
import { chanceOfAtLeastOne, chanceWithFullMulligan } from "../deck/probability.js";
import { practiceHand } from "../deck/hand.js";
import { cardListSchema, type CardList } from "../deck/schema.js";
import { keyMistakes, results } from "../match/schema.js";
import { summarizeMatches } from "../match/summary.js";
import { searchRules } from "../rules/search.js";
import { addMatch, changeCollection, listCollection, listDecks, listMatches, saveDeck, type Store } from "../store/d1.js";

export type Dependencies = { store: Store; catalog: Card[]; rules: string };

const instructions = [
  "Marvel Hero Rush TCG space. Each signed-in user has a private collection, decks and match history. Cards have English and Indonesian text.",
  "Registering cards from a photo: read each card number (top right corner), verify it with card_get, show a table of number, name and quantity, and call collection_change only after the user confirms. Never guess an unreadable card; ask.",
  "collection_change adds to existing quantities and is not idempotent: never repeat a call without checking collection_list.",
  "Quantities count every copy owned, including copies used in decks.",
  "Rules answers must come from rules_search; say so when the rules text does not settle a question.",
  "Explain in plain language without jargon, in the user's language.",
  "Coach mode (practice, mulligan, board photo or game review): first ask what the user would do and why, wait for the answer, then give your view with the reason. Teach one lesson per session.",
  "After a game, ask for result, opponent deck, who went first, the key mistake and cards stuck in hand, then call match_log.",
].join("\n");

const color = z.enum(["red", "yellow", "blue", "green", "orange", "purple"]);

const readOnly = { readOnlyHint: true, openWorldHint: false };

const reply = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });

const failure = (message: string) => ({ ...reply({ error: message }), isError: true });

export const createServer = ({ store, catalog, rules }: Dependencies): McpServer => {
  const server = new McpServer({ name: "mhr-strategy", version: "0.1.0" }, { instructions });
  const byNumber = new Map(catalog.map((card) => [card.cardNo, card]));

  const ownedQuantities = async () =>
    new Map((await listCollection(store)).map(({ cardNo, quantity }) => [cardNo, quantity]));

  const brief = (card: Card, owned: Map<string, number>) => ({
    cardNo: card.cardNo,
    name: displayName(card),
    color: card.color,
    level: card.level,
    range: card.range,
    power: card.power,
    owned: owned.get(card.cardNo) ?? 0,
  });

  const findDeck = async (name: string): Promise<CardList> => {
    const decks = await listDecks(store);
    const deck = decks.find((candidate) => candidate.name.toLowerCase() === name.toLowerCase());
    if (!deck) throw new Error(`Deck not found. Saved decks: ${decks.map((candidate) => candidate.name).join(", ")}`);
    return deck;
  };

  const analyze = async (list: CardList) => {
    const cards = resolveDeck(list, catalog);
    const owned = await ownedQuantities();
    const missing = cards
      .filter((card) => card.count > (owned.get(card.cardNo) ?? 0))
      .map((card) => ({ cardNo: card.cardNo, name: displayName(card), short: card.count - (owned.get(card.cardNo) ?? 0) }));
    return { name: list.name, size: totalCount(cards), errors: validateDeck(cards), missing, ...deckStats(cards) };
  };

  server.registerTool(
    "cards_search",
    {
      annotations: readOnly,
      description: "Search the card catalog by text (name, trait, effect, number), color, level or series.",
      inputSchema: {
        query: z.string().optional(),
        color: color.optional(),
        level: z.number().int().min(1).max(6).optional(),
        series: z.string().optional(),
        limit: z.number().int().min(1).max(100).default(30),
      },
    },
    async ({ limit, ...filter }) => {
      const found = searchCards(catalog, filter);
      const owned = await ownedQuantities();
      return reply({ total: found.length, cards: found.slice(0, limit).map((card) => brief(card, owned)) });
    },
  );

  server.registerTool(
    "card_get",
    {
      annotations: readOnly,
      description: "Full card details, including Indonesian and English effect text and owned quantity.",
      inputSchema: { cardNos: z.array(z.string()).min(1).max(60) },
    },
    async ({ cardNos }) => {
      const owned = await ownedQuantities();
      return reply({
        cards: cardNos.flatMap((cardNo) => {
          const card = byNumber.get(cardNo);
          return card ? [{ ...card, owned: owned.get(cardNo) ?? 0 }] : [];
        }),
        unknown: unknownCardNumbers(catalog, cardNos),
      });
    },
  );

  server.registerTool(
    "rules_search",
    {
      annotations: readOnly,
      description: "Search the English Comprehensive Rules 1.03. All terms must appear on the same line; rule numbers work too.",
      inputSchema: { query: z.string().min(2), limit: z.number().int().min(1).max(80).default(30) },
    },
    async ({ query, limit }) =>
      rules.trim() === ""
        ? failure("The rules text is not installed on this server.")
        : reply({ lines: searchRules(rules, query, limit) }),
  );

  server.registerTool(
    "collection_change",
    {
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
      description: "Add (positive delta) or remove (negative delta) owned copies. All changes apply together or not at all.",
      inputSchema: {
        changes: z.array(z.object({ cardNo: z.string(), delta: z.number().int().min(-999).max(999) })).min(1).max(100),
      },
    },
    async ({ changes }) => {
      const cardNos = changes.map((change) => change.cardNo);
      const unknown = unknownCardNumbers(catalog, cardNos);
      if (unknown.length > 0) return failure(`Unknown card numbers, nothing saved: ${unknown.join(", ")}`);
      try {
        await changeCollection(store, changes);
      } catch (error) {
        if (String(error).includes("CHECK")) return failure("A quantity would drop below zero, nothing saved.");
        throw error;
      }
      const owned = await ownedQuantities();
      return reply({ updated: [...new Set(cardNos)].map((cardNo) => brief(byNumber.get(cardNo)!, owned)) });
    },
  );

  server.registerTool(
    "collection_list",
    {
      annotations: readOnly,
      description: "List owned cards with totals, optionally filtered by text, color, level or series.",
      inputSchema: {
        query: z.string().optional(),
        color: color.optional(),
        level: z.number().int().min(1).max(6).optional(),
        series: z.string().optional(),
      },
    },
    async (filter) => {
      const owned = await ownedQuantities();
      const cards = catalog.filter((card) => owned.has(card.cardNo) && matchesFilter(card, filter));
      return reply({
        distinct: cards.length,
        copies: cards.reduce((sum, card) => sum + (owned.get(card.cardNo) ?? 0), 0),
        cards: cards.map((card) => brief(card, owned)),
      });
    },
  );

  server.registerTool(
    "deck_save",
    {
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      description: "Create or overwrite a deck by name. Saves drafts too and reports legality errors and missing cards.",
      inputSchema: cardListSchema.shape,
    },
    async (list) => {
      const unknown = unknownCardNumbers(catalog, list.entries.map((entry) => entry.cardNo));
      if (unknown.length > 0) return failure(`Unknown card numbers, nothing saved: ${unknown.join(", ")}`);
      await saveDeck(store, list);
      return reply(await analyze(list));
    },
  );

  server.registerTool("deck_list", { annotations: readOnly, description: "Names and sizes of saved decks." }, async () =>
    reply({
      decks: (await listDecks(store)).map((deck) => ({
        name: deck.name,
        size: deck.entries.reduce((sum, entry) => sum + entry.count, 0),
      })),
    }),
  );

  server.registerTool(
    "deck_get",
    {
      annotations: readOnly,
      description: "Cards of a saved deck with its analysis: legality, level curve, ranges, counters, missing cards.",
      inputSchema: { name: z.string() },
    },
    async ({ name }) => {
      const list = await findDeck(name);
      const owned = await ownedQuantities();
      return reply({
        analysis: await analyze(list),
        cards: resolveDeck(list, catalog).map((card) => ({ count: card.count, ...brief(card, owned) })),
      });
    },
  );

  server.registerTool(
    "draw_odds",
    {
      annotations: readOnly,
      description:
        "Exact chance of seeing at least one card matching the query in a saved deck by a given own turn (6 opening cards plus 3 per turn: 2 draws and 1 from Base Deployment).",
      inputSchema: { deckName: z.string(), query: z.string().min(2), turn: z.number().int().min(0).max(10) },
    },
    async ({ deckName, query, turn }) => {
      const cards = resolveDeck(await findDeck(deckName), catalog);
      const wanted = cards.filter((card) => matchesFilter(card, { query }));
      const deckSize = totalCount(cards);
      const copies = totalCount(wanted);
      const extraSeen = Math.min(turn * 3, deckSize - deckRules.openingHand * 2);
      return reply({
        matched: wanted.map((card) => ({ name: displayName(card), count: card.count })),
        keepOpening: chanceOfAtLeastOne(deckSize, copies, deckRules.openingHand + extraSeen),
        fullMulliganIfMissing: chanceWithFullMulligan(deckSize, copies, deckRules.openingHand, extraSeen),
      });
    },
  );

  server.registerTool(
    "draw_hand",
    {
      annotations: readOnly,
      description:
        "Deal a random practice opening hand from a saved deck. Ask the user which cards to keep before advising. To mulligan, call again with the same seed and the positions to replace. Request upcoming draws only after the user has decided.",
      inputSchema: {
        deckName: z.string(),
        seed: z.number().int().min(0).optional(),
        replacePositions: z.array(z.number().int().min(1).max(deckRules.openingHand)).default([]),
        upcoming: z.number().int().min(0).max(15).default(0),
      },
    },
    async ({ deckName, seed = crypto.getRandomValues(new Uint32Array(1))[0]!, replacePositions, upcoming }) => {
      const cards = resolveDeck(await findDeck(deckName), catalog);
      const deck = cards.flatMap((card) => Array<Card>(card.count).fill(card));
      const dealt = practiceHand(deck, { seed, handSize: deckRules.openingHand, replacePositions, upcoming });
      const owned = await ownedQuantities();
      const show = (list: Card[]) => list.map((card, index) => ({ position: index + 1, ...brief(card, owned) }));
      return reply({ seed, hand: show(dealt.hand), replaced: show(dealt.replaced), upcoming: show(dealt.upcoming) });
    },
  );

  server.registerTool(
    "match_log",
    {
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      description: "Record one played game.",
      inputSchema: {
        playedOn: z.iso.date(),
        deckName: z.string().max(100),
        opponentDeck: z.string().max(100),
        wentFirst: z.boolean(),
        result: z.enum(results),
        keyMistake: z.enum(keyMistakes).default("none"),
        stuckCards: z.array(z.string()).max(60).default([]),
        notes: z.string().max(4000).default(""),
      },
    },
    async (match) => {
      const unknown = unknownCardNumbers(catalog, match.stuckCards);
      if (unknown.length > 0) return failure(`Unknown card numbers, nothing saved: ${unknown.join(", ")}`);
      await addMatch(store, match);
      return reply({ saved: match });
    },
  );

  server.registerTool(
    "match_list",
    { annotations: readOnly, description: "All recorded games, newest first, with win and draw counts, recurring mistakes and cards often stuck in hand." },
    async () => {
      const matches = await listMatches(store);
      return reply({ summary: summarizeMatches(matches), matches });
    },
  );

  return server;
};
