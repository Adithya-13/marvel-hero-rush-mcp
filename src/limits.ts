import type { RateLimit } from "@cloudflare/workers-types";

export const isWithinLimit = async (limiter: RateLimit, key: string): Promise<boolean> =>
  (await limiter.limit({ key })).success;

export const tooManyRequests = (): Response =>
  new Response("Too many requests. Try again in a minute.", { status: 429, headers: { "Retry-After": "60" } });
