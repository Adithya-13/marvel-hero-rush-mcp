import { authorizeUrl, fetchGithubUser } from "../auth/github.js";
import { fetchGoogleUser, googleAuthorizeUrl } from "../auth/google.js";
import type { Environment } from "../environment.js";
import type { Session } from "./session.js";

export const providerIds = ["google", "github"] as const;
export type ProviderId = (typeof providerIds)[number];

export type Provider = {
  authorizeUrl: (state: string, codeChallenge: string) => string;
  fetchUser: (code: string, verifier: string) => Promise<Session>;
};

export const isProviderId = (value: string): value is ProviderId => (providerIds as readonly string[]).includes(value);

export const providerFor = (environment: Environment, id: ProviderId): Provider | null => {
  const { PUBLIC_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET } = environment;
  if (!PUBLIC_URL) return null;
  if (id === "google") {
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return null;
    const app = { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, redirectUri: `${PUBLIC_URL}/callback/web/google` };
    return {
      authorizeUrl: (state, challenge) => googleAuthorizeUrl(app, state, challenge),
      fetchUser: async (code, verifier) => {
        const user = await fetchGoogleUser(app, code, verifier);
        return { userId: `google:${user.subject}`, name: user.name };
      },
    };
  }
  if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) return null;
  const app = { clientId: GITHUB_CLIENT_ID, clientSecret: GITHUB_CLIENT_SECRET, redirectUri: `${PUBLIC_URL}/callback` };
  return {
    authorizeUrl: (state, challenge) => authorizeUrl(app, state, challenge),
    fetchUser: async (code, verifier) => {
      const user = await fetchGithubUser(app, code, verifier);
      return { userId: String(user.id), name: user.name };
    },
  };
};
