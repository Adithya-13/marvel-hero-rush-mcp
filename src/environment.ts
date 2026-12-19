import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type { D1Database, DurableObjectNamespace, KVNamespace, RateLimit } from "@cloudflare/workers-types";

export type Environment = {
  DB: D1Database;
  OAUTH_KV: KVNamespace;
  ROOMS: DurableObjectNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
  PUBLIC_URL?: string;
  USER_LIMITER: RateLimit;
  REGISTER_LIMITER: RateLimit;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  ALLOW_UNAUTHENTICATED?: string;
};
