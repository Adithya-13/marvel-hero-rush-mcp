import type { KVNamespace } from "@cloudflare/workers-types";
import { describe, expect, it } from "vitest";
import type { Environment } from "../src/environment.js";
import { readCookie, setCookie } from "../src/web/cookies.js";
import { handleWeb } from "../src/web/router.js";
import { endSession, readSession, startSession } from "../src/web/session.js";
import { splitAbilities } from "../web/src/text.js";

const memoryKv = (): KVNamespace => {
  const values = new Map<string, string>();
  return {
    get: async (key: string, type?: string) => {
      const value = values.get(key);
      return value === undefined ? null : type === "json" ? JSON.parse(value) : value;
    },
    put: async (key: string, value: string) => void values.set(key, value),
    delete: async (key: string) => void values.delete(key),
  } as unknown as KVNamespace;
};

const allowAll = { limit: async () => ({ success: true }) };
const environment = (extra: Partial<Environment> = {}): Environment =>
  ({ OAUTH_KV: memoryKv(), REGISTER_LIMITER: allowAll, USER_LIMITER: allowAll, ...extra }) as unknown as Environment;

const withCookie = (url: string, setCookieHeader: string, init: RequestInit = {}): Request =>
  new Request(url, { ...init, headers: { ...init.headers, cookie: setCookieHeader.split(";")[0] ?? "" } });

describe("cookies", () => {
  it("reads one cookie among several", () => {
    const request = new Request("https://site.test/", { headers: { cookie: "a=1; mhr_session=x=y; b=2" } });
    expect([readCookie(request, "mhr_session"), readCookie(request, "missing")]).toEqual(["x=y", null]);
  });

  it("writes cookies scripts cannot read", () => {
    expect(setCookie("n", "v", 60)).toBe("n=v; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=60");
  });
});

describe("sessions", () => {
  it("round-trips and ends", async () => {
    const kv = memoryKv();
    const cookie = await startSession(kv, { userId: "google:1", name: "Ana" });
    const request = withCookie("https://site.test/", cookie);
    expect(await readSession(kv, request)).toEqual({ userId: "google:1", name: "Ana" });
    await endSession(kv, request);
    expect(await readSession(kv, request)).toBeNull();
  });

  it("ignores an unknown token", async () => {
    expect(await readSession(memoryKv(), withCookie("https://site.test/", "mhr_session=nope"))).toBeNull();
  });
});

describe("web routes", () => {
  it("leaves other paths to the MCP and OAuth handlers", async () => {
    const results = await Promise.all(
      ["/mcp", "/authorize", "/callback", "/oauth/token", "/"].map((path) => handleWeb(new Request(`https://site.test${path}`), environment())),
    );
    expect(results).toEqual([null, null, null, null, null]);
  });

  it("describes a visitor who is not signed in", async () => {
    const response = await handleWeb(
      new Request("https://site.test/api/me"),
      environment({ PUBLIC_URL: "https://site.test", GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" }),
    );
    expect(await response?.json()).toEqual({ user: null, providers: ["google"] });
  });

  it("starts Google sign-in with a state bound to the browser", async () => {
    const response = await handleWeb(
      new Request("https://site.test/login/google"),
      environment({ PUBLIC_URL: "https://site.test", GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" }),
    );
    const target = new URL(response?.headers.get("Location") ?? "");
    expect([response?.status, target.host, target.searchParams.get("redirect_uri")]).toEqual([
      302,
      "accounts.google.com",
      "https://site.test/callback/web/google",
    ]);
    expect(response?.headers.get("Set-Cookie")).toContain(`mhr_login=${target.searchParams.get("state")}`);
  });

  it("finishes GitHub sign-in on the shared callback only for a state this browser started", async () => {
    const env = environment({ PUBLIC_URL: "https://site.test", GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret" });
    const begun = await handleWeb(new Request("https://site.test/login/github"), env);
    const target = new URL(begun?.headers.get("Location") ?? "");
    expect(target.searchParams.get("redirect_uri")).toBe("https://site.test/callback");
    const mine = await handleWeb(new Request("https://site.test/callback?state=abc&code=x", { headers: { cookie: "mhr_login=abc" } }), env);
    const other = await handleWeb(new Request("https://site.test/callback?state=abc&code=x", { headers: { cookie: "mhr_login=zzz" } }), env);
    expect([mine?.headers.get("Location"), other]).toEqual(["/#/akun?gagal=1", null]);
  });

  it("rejects a callback whose state does not match the browser", async () => {
    const response = await handleWeb(
      new Request("https://site.test/callback/web/google?state=abc&code=xyz", { headers: { cookie: "mhr_login=other" } }),
      environment({ PUBLIC_URL: "https://site.test", GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" }),
    );
    expect([response?.status, response?.headers.get("Location"), response?.headers.get("Set-Cookie")]).toEqual([302, "/#/akun?gagal=1", null]);
  });

  it("refuses unknown providers and the dev login away from localhost", async () => {
    const env = environment({ PUBLIC_URL: "https://site.test", ALLOW_UNAUTHENTICATED: "true" });
    const statuses = await Promise.all(
      ["/login/dev", "/login/other", "/login/github"].map(async (path) => (await handleWeb(new Request(`https://site.test${path}`), env))?.status),
    );
    expect(statuses).toEqual([404, 404, 404]);
  });

  it.each(["/api/collection", "/api/decks", "/api/games", "/api/games/abc", "/api/matches", "/api/matches/1"])("keeps %s for signed-in players", async (path) => {
    const response = await handleWeb(new Request(`https://site.test${path}`), environment());
    expect(response?.status).toBe(401);
  });

  it("only signs out on a same-origin POST", async () => {
    const env = environment();
    const cookie = await startSession(env.OAUTH_KV, { userId: "1", name: "Ana" });
    const attempt = (init: RequestInit) => handleWeb(withCookie("https://site.test/logout", cookie, init), env);
    expect((await attempt({ method: "POST", headers: { origin: "https://evil.test" } }))?.status).toBe(403);
    expect((await attempt({ method: "GET" }))?.status).toBe(403);
    expect(await readSession(env.OAUTH_KV, withCookie("https://site.test/", cookie))).not.toBeNull();
    expect((await attempt({ method: "POST", headers: { origin: "https://site.test" } }))?.status).toBe(204);
    expect(await readSession(env.OAUTH_KV, withCookie("https://site.test/", cookie))).toBeNull();
  });
});

describe("ability text", () => {
  it.each([
    ["TRIG\u3010FIELD\u3011:Draw. ACTI\u3010HAND\u3011:Discard.", 2],
    ["\u3010UNIQUE\u3011 COUNTER\u00b7ACTI\u3010HAND\u3011\uff1aPlace. TRIG\u3010FIELD\u3011\uff1aPrune.", 3],
    ["[TRIG](FIELD) Ambil. [ACTI](BACK/ONCE PER TURN) Buka.", 2],
    ["[UNIQUE] [COUNTER\u00b7ACTI HAND] Tempatkan.  [TRIG FIELD] Prune.", 3],
    ["[HIT&RUN]", 1],
    ["", 0],
  ])("splits %j into %i parts", (effect, parts) => {
    const split = splitAbilities(effect);
    expect(split).toHaveLength(parts);
    expect(split.join(" ").replace(/\s+/g, " ")).toBe(effect.replace(/\s+/g, " ").trim());
  });
});
