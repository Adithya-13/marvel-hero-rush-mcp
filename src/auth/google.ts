import { z } from "zod";

export type GoogleApp = { clientId: string; clientSecret: string; redirectUri: string };
export type GoogleUser = { subject: string; name: string };

const tokenSchema = z.object({ access_token: z.string() });
const userSchema = z.object({ sub: z.string().min(1), name: z.string().nullish() });

export const googleAuthorizeUrl = (app: GoogleApp, state: string, codeChallenge: string): string => {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: app.clientId,
    redirect_uri: app.redirectUri,
    response_type: "code",
    scope: "openid profile",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url.toString();
};

export const fetchGoogleUser = async (app: GoogleApp, code: string, verifier: string): Promise<GoogleUser> => {
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: app.clientId,
      client_secret: app.clientSecret,
      code,
      redirect_uri: app.redirectUri,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  const { access_token } = tokenSchema.parse(await tokenResponse.json());
  const userResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  const user = userSchema.parse(await userResponse.json());
  return { subject: user.sub, name: user.name?.trim() || "Pemain" };
};
