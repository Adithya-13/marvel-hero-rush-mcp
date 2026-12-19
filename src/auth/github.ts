import { z } from "zod";

export type GithubApp = { clientId: string; clientSecret: string; redirectUri: string };

const tokenSchema = z.object({ access_token: z.string() });
const userSchema = z.object({ id: z.number(), login: z.string(), name: z.string().nullish() });

export type GithubUser = { id: number; name: string };
const userAgent = "mhr-strategy";

export const challengeFor = async (verifier: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
};

export const authorizeUrl = (app: GithubApp, state: string, codeChallenge: string): string => {
  const url = new URL("https://github.com/login/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: app.clientId,
    redirect_uri: app.redirectUri,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
};

export const fetchGithubUser = async (app: GithubApp, code: string, verifier: string): Promise<GithubUser> => {
  const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "User-Agent": userAgent },
    body: new URLSearchParams({
      client_id: app.clientId,
      client_secret: app.clientSecret,
      code,
      redirect_uri: app.redirectUri,
      code_verifier: verifier,
    }),
  });
  const { access_token } = tokenSchema.parse(await tokenResponse.json());
  const userResponse = await fetch("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${access_token}`, Accept: "application/vnd.github+json", "User-Agent": userAgent },
  });
  const user = userSchema.parse(await userResponse.json());
  return { id: user.id, name: user.name?.trim() || user.login };
};

export const fetchGithubUserId = async (app: GithubApp, code: string, verifier: string): Promise<number> =>
  (await fetchGithubUser(app, code, verifier)).id;
