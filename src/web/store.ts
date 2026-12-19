import type { Environment } from "../environment.js";
import { isWithinLimit, tooManyRequests } from "../limits.js";
import type { Store } from "../store/d1.js";
import { json } from "./http.js";
import { readSession } from "./session.js";

export const openStore = async (request: Request, environment: Environment): Promise<Store | Response> => {
  const session = await readSession(environment.OAUTH_KV, request);
  if (!session) return json({ error: "Masuk dulu." }, 401);
  if (!(await isWithinLimit(environment.USER_LIMITER, session.userId))) return tooManyRequests();
  return { db: environment.DB, userId: session.userId };
};
