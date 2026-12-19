import type { ExecutionContext } from "@cloudflare/workers-types";
import { createProvider } from "./auth/provider.js";
import type { Environment } from "./environment.js";
import { isWithinLimit, tooManyRequests } from "./limits.js";
import { isAllowedLocalRequest } from "./mcp/access.js";
import { handleMcp } from "./mcp/handle.js";
import { handleWeb } from "./web/router.js";

export { GameRoom } from "./room/object.js";

export default {
  async fetch(request: Request, environment: Environment, context: ExecutionContext): Promise<Response> {
    if (new URL(request.url).pathname === "/oauth/register") {
      const visitor = request.headers.get("cf-connecting-ip") ?? "unknown";
      if (!(await isWithinLimit(environment.REGISTER_LIMITER, visitor))) return tooManyRequests();
    }
    const web = await handleWeb(request, environment);
    if (web) return web;
    if (isAllowedLocalRequest(request, environment.ALLOW_UNAUTHENTICATED)) return handleMcp(request, environment, "local");
    if (!environment.PUBLIC_URL) return new Response("Not configured", { status: 503 });
    return createProvider(environment.PUBLIC_URL).fetch(request as never, environment, context as never);
  },
};
