import { readFile } from "node:fs/promises";
import type { D1Database, KVNamespace } from "@cloudflare/workers-types";
import { afterAll, beforeAll, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import type { Environment } from "../src/environment.js";
import { signedIn } from "../src/web/login.js";
import { readSession } from "../src/web/session.js";

type Bindings = { DB: D1Database; OAUTH_KV: KVNamespace };
let bindings: Bindings;
let dispose: () => Promise<void>;

const userAfterLogin = async (userId: string): Promise<string | undefined> => {
  const response = await signedIn(bindings as unknown as Environment, { userId, name: "Ana" });
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("mhr_session=")) ?? "";
  const request = new Request("https://site.test/", { headers: { cookie: cookie.split(";")[0] ?? "" } });
  return (await readSession(bindings.OAUTH_KV, request))?.userId;
};

beforeAll(async () => {
  const proxy = await getPlatformProxy<Bindings>({ persist: false });
  bindings = proxy.env;
  dispose = proxy.dispose;
  for (const name of ["0005_users", "0008_account_links"]) {
    await bindings.DB.prepare((await readFile(`migrations/${name}.sql`, "utf8")).trim()).run();
  }
  await bindings.DB.prepare("INSERT INTO account_links (login_id, user_id) VALUES ('google:1', '42')").run();
});
afterAll(() => dispose());

it("opens the linked account for a linked login", async () => {
  expect(await userAfterLogin("google:1")).toBe("42");
});

it("keeps every other login on its own account", async () => {
  expect([await userAfterLogin("google:2"), await userAfterLogin("42"), await userAfterLogin("7")]).toEqual(["google:2", "42", "7"]);
});
