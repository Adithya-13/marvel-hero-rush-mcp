import { z } from "zod";
import { challengeFor } from "../auth/github.js";
import type { Environment } from "../environment.js";
import { accountOf, rememberUser } from "../store/d1.js";
import { readCookie, setCookie } from "./cookies.js";
import type { Provider, ProviderId } from "./providers.js";
import { randomToken, startSession, type Session } from "./session.js";

const pendingSchema = z.object({ verifier: z.string(), providerId: z.string() });
const pendingCookie = "mhr_login";
const pendingSeconds = 600;
const pendingKey = (state: string): string => `web:login:${state}`;

const redirect = (location: string, cookies: string[] = []): Response => {
  const headers = new Headers({ Location: location });
  cookies.forEach((cookie) => headers.append("Set-Cookie", cookie));
  return new Response(null, { status: 302, headers });
};

export const isPendingLogin = (request: Request): boolean => {
  const state = new URL(request.url).searchParams.get("state");
  return state !== null && state === readCookie(request, pendingCookie);
};

export const signedIn = async (environment: Environment, session: Session): Promise<Response> => {
  await rememberUser(environment.DB, session.userId, session.name);
  return redirect("/", [await startSession(environment.OAUTH_KV, { ...session, userId: await accountOf(environment.DB, session.userId) }), setCookie(pendingCookie, "", 0)]);
};

export const beginLogin = async (environment: Environment, providerId: ProviderId, provider: Provider): Promise<Response> => {
  const state = randomToken();
  const verifier = randomToken();
  await environment.OAUTH_KV.put(pendingKey(state), JSON.stringify({ verifier, providerId }), {
    expirationTtl: pendingSeconds,
  });
  return redirect(provider.authorizeUrl(state, await challengeFor(verifier)), [setCookie(pendingCookie, state, pendingSeconds)]);
};

export const finishLogin = async (
  request: Request,
  environment: Environment,
  providerId: ProviderId,
  provider: Provider,
): Promise<Response> => {
  const { searchParams } = new URL(request.url);
  const state = searchParams.get("state");
  const code = searchParams.get("code");
  if (!state || !code || state !== readCookie(request, pendingCookie)) return redirect("/#/akun?gagal=1");
  const pending = pendingSchema.safeParse(await environment.OAUTH_KV.get(pendingKey(state), "json"));
  await environment.OAUTH_KV.delete(pendingKey(state));
  if (!pending.success || pending.data.providerId !== providerId) return redirect("/#/akun?gagal=1");
  return signedIn(environment, await provider.fetchUser(code, pending.data.verifier));
};
