import { AuthorizationError } from "@cloudflare/workers-oauth-provider";
import type { Environment } from "../environment.js";
import { consentPage, escapeHtml } from "./consentPage.js";
import { authorizeUrl, challengeFor, fetchGithubUserId, type GithubApp } from "./github.js";
import { isTrustedRedirect } from "./policy.js";

const plain = (message: string, status: number): Response =>
  new Response(escapeHtml(message), { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

const githubApp = (environment: Environment): GithubApp | null => {
  const { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, PUBLIC_URL } = environment;
  if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET || !PUBLIC_URL) return null;
  return { clientId: GITHUB_CLIENT_ID, clientSecret: GITHUB_CLIENT_SECRET, redirectUri: `${PUBLIC_URL}/callback` };
};

const showConsent = async (request: Request, environment: Environment): Promise<Response> => {
  const oauth = environment.OAUTH_PROVIDER;
  const authRequest = await oauth.parseAuthRequest(request);
  if (!isTrustedRedirect(authRequest.redirectUri)) return plain("Redirect URI is not allowed.", 400);
  const details = await oauth.describeConsent(authRequest);
  const consent = await oauth.beginConsent(authRequest);
  consent.headers.set("Content-Type", "text/html; charset=utf-8");
  const redirectHost = new URL(authRequest.redirectUri).host;
  return new Response(consentPage(details, redirectHost, consent.handle), { headers: consent.headers });
};

const submitConsent = async (request: Request, environment: Environment, app: GithubApp): Promise<Response> => {
  const oauth = environment.OAUTH_PROVIDER;
  const form = await request.formData();
  const handle = String(form.get("handle"));
  if (form.get("decision") !== "approve") {
    const denied = await oauth.denyConsent(request, handle);
    return new Response(null, { status: 302, headers: denied.headers });
  }
  const approved = await oauth.approveConsent(request, handle);
  const verifier = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const { state, headers } = await oauth.beginUpstream(approved.request, {
    data: { verifier },
    headers: approved.headers,
  });
  headers.set("Location", authorizeUrl(app, state, await challengeFor(verifier)));
  return new Response(null, { status: 302, headers });
};

const finishSignIn = async (request: Request, environment: Environment, app: GithubApp): Promise<Response> => {
  const oauth = environment.OAUTH_PROVIDER;
  const { request: original, data, headers } = await oauth.finishUpstream<{ verifier: string }>(request);
  const code = new URL(request.url).searchParams.get("code");
  if (!code) return plain("GitHub sign-in was cancelled. Start again from your AI app.", 400);
  const githubId = await fetchGithubUserId(app, code, data.verifier);
  const { redirectTo } = await oauth.completeAuthorization({
    request: original,
    userId: String(githubId),
    metadata: {},
    scope: original.scope,
    props: { githubId },
  });
  headers.set("Location", redirectTo);
  return new Response(null, { status: 302, headers });
};

export const signInHandler = {
  async fetch(request: Request, environment: Environment): Promise<Response> {
    const { pathname } = new URL(request.url);
    const app = githubApp(environment);
    if (pathname !== "/authorize" && pathname !== "/callback") return plain("Not found", 404);
    if (!app) return plain("GitHub sign-in is not configured yet.", 503);
    try {
      if (pathname === "/callback") return await finishSignIn(request, environment, app);
      if (request.method === "GET") return await showConsent(request, environment);
      if (request.method === "POST") return await submitConsent(request, environment, app);
      return plain("Method not allowed", 405);
    } catch (error) {
      if (error instanceof AuthorizationError) {
        if (error.redirectTo) return new Response(null, { status: 302, headers: { Location: error.redirectTo } });
        return plain(error.description, 400);
      }
      throw error;
    }
  },
};
