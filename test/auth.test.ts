import { describe, expect, it } from "vitest";
import { escapeHtml } from "../src/auth/consentPage.js";
import { authorizeUrl, challengeFor } from "../src/auth/github.js";
import { hasTrustedRedirect, isTrustedRedirect, userIdFrom } from "../src/auth/policy.js";

describe("redirect policy", () => {
  it("allows Claude and loopback callbacks", () => {
    expect(isTrustedRedirect("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(isTrustedRedirect("http://localhost:5555/callback")).toBe(true);
    expect(isTrustedRedirect("https://claude.ai.evil.example/callback")).toBe(false);
    expect(isTrustedRedirect("http://claude.ai/callback")).toBe(false);
    expect(isTrustedRedirect("not a url")).toBe(false);
  });

  it.each([
    "http://127.0.0.1:43121/callback/abc",
    "http://localhost:7777/oauth/callback",
    "https://chatgpt.com/connector_platform_oauth_redirect",
    "https://chatgpt.com/connector/oauth/abc_123",
    "https://vscode.dev/redirect",
    "cursor://anysphere.cursor-mcp/oauth/callback",
  ])("allows %s", (uri) => {
    expect(isTrustedRedirect(uri)).toBe(true);
  });

  it.each([
    "https://chatgpt.com/other",
    "https://chatgpt.com/connector/oauth/../../evil",
    "https://vscode.dev/redirect/evil",
    "cursor://evil.extension/oauth/callback",
    "javascript:alert(1)",
  ])("rejects %s", (uri) => {
    expect(isTrustedRedirect(uri)).toBe(false);
  });

  it("requires at least one trusted redirect to register", () => {
    expect(hasTrustedRedirect(["other://callback", "https://claude.ai/cb"])).toBe(true);
    expect(hasTrustedRedirect(["https://evil.example/cb"])).toBe(false);
    expect(hasTrustedRedirect([])).toBe(false);
    expect(hasTrustedRedirect(undefined)).toBe(false);
  });
});

describe("user id", () => {
  it("comes only from a valid GitHub id", () => {
    expect(userIdFrom({ githubId: 42 })).toBe("42");
    expect([userIdFrom({}), userIdFrom(undefined), userIdFrom({ githubId: "local" }), userIdFrom({ githubId: 0 })]).toEqual([
      null, null, null, null,
    ]);
  });
});

describe("github helpers", () => {
  it("builds a PKCE challenge matching the RFC 7636 example", async () => {
    expect(await challengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("builds the authorize URL and escapes html", () => {
    const url = new URL(authorizeUrl({ clientId: "id", clientSecret: "secret", redirectUri: "https://a.example/callback" }, "s", "c"));
    expect(url.searchParams.get("state")).toBe("s");
    expect(url.toString()).not.toContain("secret");
    expect(escapeHtml(`<a "b">`)).toBe("&#60;a &#34;b&#34;&#62;");
  });
});
