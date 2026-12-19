import { readdirSync, readFileSync } from "node:fs";
import type { D1Database, KVNamespace } from "@cloudflare/workers-types";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import type { Environment } from "../src/environment.js";
import type { LoggedMatch, Match, Result } from "../src/match/schema.js";
import { matchStats, otherNames, percentOf, rateOf, suggestNames } from "../src/match/stats.js";
import { listGames, saveGame } from "../src/store/d1.js";
import { handleWeb } from "../src/web/router.js";
import { startSession } from "../src/web/session.js";

const site = "https://site.test";
const path = (relative: string) => new URL(relative, import.meta.url);
const allowAll = { limit: async () => ({ success: true }) };
let env: Environment;
let dispose: () => Promise<void>;
let ana: string;
let budi: string;

const sessionOf = async (userId: string): Promise<string> => (await startSession(env.OAUTH_KV, { userId, name: userId })).split(";")[0] ?? "";

const send = async (cookie: string, method: string, target: string, body?: unknown, origin = site): Promise<{ status: number; body: { matches?: LoggedMatch[] } }> => {
  const response = await handleWeb(
    new Request(`${site}${target}`, { method, headers: { cookie, origin }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }),
    env,
  );
  return { status: response?.status ?? 0, body: (await response?.json()) as { matches?: LoggedMatch[] } };
};
const matchesOf = async (cookie: string): Promise<LoggedMatch[]> => (await send(cookie, "GET", "/api/matches")).body.matches ?? [];

beforeAll(async () => {
  const proxy = await getPlatformProxy<{ DB: D1Database; OAUTH_KV: KVNamespace }>({ persist: false });
  dispose = proxy.dispose;
  env = { ...proxy.env, REGISTER_LIMITER: allowAll, USER_LIMITER: allowAll } as unknown as Environment;
  for (const file of readdirSync(path("../migrations")).sort()) {
    const statements = readFileSync(path(`../migrations/${file}`), "utf8").split(/;\s*\n/);
    for (const statement of statements.map((text) => text.trim()).filter(Boolean)) await proxy.env.DB.prepare(statement).run();
  }
  ana = await sessionOf("ana");
  budi = await sessionOf("budi");
}, 60_000);

afterAll(() => dispose());

const entry = { playedOn: "2026-12-20", deckName: " Biru Ungu ", opponentDeck: "Doom", wentFirst: true, result: "draw", notes: "" };

describe("match routes", () => {
  it("logs a match, keeps a draw a draw, and shows it only to its owner", async () => {
    expect((await send(ana, "POST", "/api/matches", entry)).status).toBe(201);
    expect(await matchesOf(ana)).toEqual([expect.objectContaining({ ...entry, deckName: "Biru Ungu", keyMistake: "none", stuckCards: [] })]);
    expect(await matchesOf(budi)).toEqual([]);
  });

  it("reads rows saved before draws existed", async () => {
    await env.DB.prepare("INSERT INTO matches (user_id, played_on, deck_name, opponent_deck, went_first, result) VALUES ('budi', '2026-01-01', 'Lama', 'x', 0, 'win')").run();
    expect((await matchesOf(budi)).map(({ result }) => result)).toEqual(["win"]);
  });

  it("deletes only the owner's match", async () => {
    const id = (await matchesOf(ana))[0]?.id;
    await send(budi, "DELETE", `/api/matches/${id}`);
    expect(await matchesOf(ana)).toHaveLength(1);
    expect((await send(ana, "DELETE", `/api/matches/${id}`)).status).toBe(200);
    expect(await matchesOf(ana)).toEqual([]);
  });

  it.each([
    ["an empty opponent", { ...entry, opponentDeck: "  " }],
    ["an unknown result", { ...entry, result: "menang" }],
    ["a broken date", { ...entry, playedOn: "20/12/2026" }],
    ["a note that is too long", { ...entry, notes: "x".repeat(501) }],
    ["no body", undefined],
  ])("refuses %s", async (_, body) => {
    expect((await send(ana, "POST", "/api/matches", body)).status).toBe(400);
  });

  it("refuses other origins, odd ids and other methods", async () => {
    expect((await send(ana, "POST", "/api/matches", entry, "https://evil.test")).status).toBe(403);
    expect((await send(ana, "DELETE", "/api/matches/1", undefined, "https://evil.test")).status).toBe(403);
    expect((await send(ana, "DELETE", "/api/matches/abc")).status).toBe(404);
    expect((await send(ana, "PUT", "/api/matches", entry)).status).toBe(405);
  });
});

describe("saved games", () => {
  it("tells games against people from games against the bot", async () => {
    const store = { db: env.DB, userId: "ana" };
    const setup = { seed: 1, decks: ["SD03-016x2", "SD03-016x2"] as [string, string], names: ["A", "B"] as [string, string], first: 0 as const };
    const game = { myDeck: "A", foeDeck: "B", outcome: "win" as const, myPoints: 9, foePoints: 1, turns: 5, wentFirst: true };
    await saveGame(store, { ...game, id: "lawan-bot", record: { setup, choices: [] } });
    await saveGame(store, { ...game, id: "lawan-orang", record: { setup, choices: [], seat: 0 } });
    expect(new Map((await listGames(store)).map(({ id, online }) => [id, online]))).toEqual(new Map([["lawan-bot", false], ["lawan-orang", true]]));
  });
});

const played = (deckName: string, opponentDeck: string, wentFirst: boolean, result: Result): Match => ({
  playedOn: "2026-12-20",
  deckName,
  opponentDeck,
  wentFirst,
  result,
  keyMistake: "none",
  stuckCards: [],
  notes: "",
});

describe("match stats", () => {
  const stats = matchStats([
    played("Biru", "Doom", true, "win"),
    played("biru ", "GOTG", false, "loss"),
    played("Merah", "doom", true, "draw"),
    played("Biru", "Doom", true, "win"),
  ]);

  it("counts a draw as a game that was not won", () => {
    expect(stats.overall).toEqual({ label: "Semua", played: 4, wins: 2, losses: 1, draws: 1 });
    expect(percentOf(stats.overall)).toBe(50);
  });

  it("splits by turn order", () => {
    expect(stats.turns.map(({ label, played: games, wins }) => [label, games, wins])).toEqual([
      ["Duluan", 3, 2],
      ["Kedua", 1, 0],
    ]);
  });

  it("groups decks by name whatever the case, most played first", () => {
    expect(stats.mine.map(({ label, played: games }) => [label, games])).toEqual([["Biru", 3], ["Merah", 1]]);
    expect(stats.foes.map(({ label, played: games }) => [label, games])).toEqual([["Doom", 3], ["GOTG", 1]]);
  });

  it("has no percentage trouble without games", () => {
    expect(percentOf(rateOf("Semua", []))).toBe(0);
  });
});

describe("deck name suggestions", () => {
  it("offers earlier names once, newest first, and narrows while typing", () => {
    const names = ["Doom", "GOTG", "doom", "Doctor Strange"];
    expect(suggestNames(names, "", 2)).toEqual(["Doom", "GOTG"]);
    expect(suggestNames(names, "do", 5)).toEqual(["Doom", "Doctor Strange"]);
    expect(suggestNames(names, "Doom", 5)).toEqual([]);
  });

  it("leaves out names already listed elsewhere", () => {
    expect(otherNames(["Biru", "Merah"], ["biru"])).toEqual(["Merah"]);
  });
});
