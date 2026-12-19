import { readdirSync, readFileSync } from "node:fs";
import type { D1Database } from "@cloudflare/workers-types";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import { isAllowedLocalRequest } from "../src/mcp/access.js";
import { createServer } from "../src/mcp/server.js";
import { catalog, legalDeck, rules } from "./fixtures.js";

const path = (relative: string) => new URL(relative, import.meta.url);

const owner = new Client({ name: "owner", version: "0.0.0" });
const stranger = new Client({ name: "stranger", version: "0.0.0" });
let db: D1Database;
let dispose: () => Promise<void>;

const callAs = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
  const result = await client.callTool({ name, arguments: args });
  const [first] = result.content as { text: string }[];
  return { isError: result.isError === true, text: first!.text, body: result.isError ? null : JSON.parse(first!.text) };
};

const call = (name: string, args: Record<string, unknown> = {}) => callAs(owner, name, args);

const connect = async (client: Client, userId: string) => {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer({ store: { db, userId }, catalog, rules }).connect(serverSide);
  await client.connect(clientSide);
};

const applyMigration = async (file: string) => {
  const statements = readFileSync(path(`../migrations/${file}`), "utf8").split(/;\s*\n/);
  for (const statement of statements.map((text) => text.trim()).filter(Boolean)) await db.prepare(statement).run();
};

beforeAll(async () => {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({ persist: false });
  dispose = proxy.dispose;
  db = proxy.env.DB;
  const files = readdirSync(path("../migrations")).sort();
  for (const file of files.filter((name) => name < "0004")) await applyMigration(file);
  await db.prepare("INSERT INTO collection (card_no, quantity) VALUES ('TS01-001', 3)").run();
  await db.prepare("INSERT INTO decks (name, entries) VALUES ('Old deck', '[]')").run();
  await db
    .prepare("INSERT INTO matches (played_on, deck_name, opponent_deck, went_first, result) VALUES ('2026-01-01', 'Old deck', 'x', 1, 'win')")
    .run();
  for (const file of files.filter((name) => name >= "0004")) await applyMigration(file);
  await connect(owner, "1");
  await connect(stranger, "2");
  await call("collection_change", { changes: legalDeck.entries.map(({ cardNo, count }) => ({ cardNo, delta: count })) });
  await call("deck_save", legalDeck);
}, 60_000);

afterAll(async () => {
  await owner.close();
  await stranger.close();
  await dispose();
});

describe("multi-user migration", () => {
  it("keeps existing rows until they are claimed", async () => {
    const count = (table: string) =>
      db.prepare(`SELECT count(*) AS total FROM ${table} WHERE user_id = 'unclaimed'`).first<number>("total");
    expect(await Promise.all(["collection", "decks", "matches"].map(count))).toEqual([1, 1, 1]);
  });
});

describe("user isolation", () => {
  it("hides one user's data from another", async () => {
    await call("match_log", { playedOn: "2026-12-01", deckName: "Sample deck", opponentDeck: "x", wentFirst: true, result: "win" });
    expect((await callAs(stranger, "collection_list")).body.copies).toBe(0);
    expect((await callAs(stranger, "deck_list")).body.decks).toEqual([]);
    expect((await callAs(stranger, "match_list")).body.matches).toEqual([]);
    expect((await callAs(stranger, "deck_get", { name: "Sample deck" })).isError).toBe(true);
    await db.prepare("DELETE FROM matches WHERE user_id = '1'").run();
  });

  it("does not let one user's writes change another's data", async () => {
    await callAs(stranger, "deck_save", { name: "Sample deck", entries: [{ cardNo: "TS01-001", count: 1 }] });
    await callAs(stranger, "collection_change", { changes: [{ cardNo: "TS01-001", delta: 1 }] });
    await callAs(stranger, "collection_change", { changes: [{ cardNo: "TS01-001", delta: -1 }] });
    expect((await call("deck_get", { name: "Sample deck" })).body.analysis.size).toBe(50);
    expect((await call("collection_list")).body.copies).toBe(50);
  });
});

describe("mcp server", () => {
  it("marks only tools that never write as read-only", async () => {
    const { tools } = await owner.listTools();
    const writers = tools.filter((tool) => tool.annotations?.readOnlyHint !== true).map((tool) => tool.name);
    expect(writers.sort()).toEqual(["collection_change", "deck_save", "match_log"]);
  });

  it("reports a legal, fully owned deck", async () => {
    const deck = await call("deck_get", { name: "Sample deck" });
    expect(deck.body.analysis).toMatchObject({ size: 50, errors: [], missing: [] });
  });

  it("adds and removes copies", async () => {
    const added = await call("collection_change", { changes: [{ cardNo: "TS01-020", delta: 2 }] });
    expect(added.body.updated[0].owned).toBe(2);
    await call("collection_change", { changes: [{ cardNo: "TS01-020", delta: -2 }] });
    expect((await call("collection_list")).body.copies).toBe(50);
  });

  it("saves nothing when any change is invalid", async () => {
    const unknown = await call("collection_change", {
      changes: [{ cardNo: "TS01-020", delta: 1 }, { cardNo: "XX99-999", delta: 1 }],
    });
    const negative = await call("collection_change", {
      changes: [{ cardNo: "TS01-020", delta: 1 }, { cardNo: "TS01-001", delta: -5 }],
    });
    expect([unknown.isError, negative.isError]).toEqual([true, true]);
    expect((await call("collection_list")).body.copies).toBe(50);
  });

  it("reports missing cards for a drafted deck", async () => {
    const saved = await call("deck_save", { name: "draft", entries: [{ cardNo: "TS01-020", count: 3 }] });
    expect(saved.body.missing).toEqual([expect.objectContaining({ cardNo: "TS01-020", short: 3 })]);
    expect((await call("deck_list")).body.decks).toHaveLength(2);
  });

  it("answers draw odds, rules and cards", async () => {
    const odds = await call("draw_odds", { deckName: "Sample deck", query: "TS01-017", turn: 0 });
    expect(odds.body.keepOpening).toBeCloseTo(1 - (44 * 43) / (50 * 49), 10);
    expect((await call("rules_search", { query: "draws 6 cards" })).body.lines).toHaveLength(1);
    expect((await call("cards_search", { query: "hit&run", color: "green" })).body.total).toBe(10);
  });

  it("records matches", async () => {
    const match = { playedOn: "2026-12-06", deckName: "draft", opponentDeck: "GOTG", wentFirst: true, result: "loss", keyMistake: "stuck_hand", stuckCards: ["TS01-008"] };
    await call("match_log", match);
    const listed = (await call("match_list")).body;
    expect(listed.matches[0]).toMatchObject(match);
    expect(listed.summary).toEqual({ played: 1, wins: 0, draws: 0, mistakes: { stuck_hand: 1 }, stuckCards: { "TS01-008": 1 } });
  });

  it("reports a draw as a draw", async () => {
    await call("match_log", { playedOn: "2026-12-07", deckName: "draft", opponentDeck: "Doom", wentFirst: false, result: "draw" });
    const listed = (await call("match_list")).body;
    expect([listed.matches[0].result, listed.summary.played, listed.summary.wins, listed.summary.draws]).toEqual(["draw", 2, 0, 1]);
  });

  it("deals a repeatable practice hand and mulligans chosen positions", async () => {
    const deckName = "Sample deck";
    const first = (await call("draw_hand", { deckName, seed: 11 })).body;
    const again = (await call("draw_hand", { deckName, seed: 11 })).body;
    const changed = (await call("draw_hand", { deckName, seed: 11, replacePositions: [1, 2] })).body;
    expect(first.hand).toHaveLength(6);
    expect(again.hand).toEqual(first.hand);
    expect(changed.hand).toHaveLength(6);
    expect(changed.replaced.map((card: { cardNo: string }) => card.cardNo)).toEqual(
      first.hand.slice(0, 2).map((card: { cardNo: string }) => card.cardNo),
    );
    expect(changed.hand.slice(0, 4).map((card: { cardNo: string }) => card.cardNo)).toEqual(
      first.hand.slice(2).map((card: { cardNo: string }) => card.cardNo),
    );
  });
});

describe("local access guard", () => {
  const local = "http://localhost:8787/mcp";

  it("allows only flagged, local, non-browser requests", () => {
    expect(isAllowedLocalRequest(new Request(local), "true")).toBe(true);
    expect(isAllowedLocalRequest(new Request(local), undefined)).toBe(false);
    expect(isAllowedLocalRequest(new Request("https://mhr.example.workers.dev/mcp"), "true")).toBe(false);
    expect(isAllowedLocalRequest(new Request(local, { headers: { origin: "https://evil.example" } }), "true")).toBe(false);
  });
});
