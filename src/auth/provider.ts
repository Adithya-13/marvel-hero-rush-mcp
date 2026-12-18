import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import type { Environment } from "../environment.js";
import { isWithinLimit, tooManyRequests } from "../limits.js";
import { handleMcp } from "../mcp/handle.js";
import { signInHandler } from "./handler.js";
import { hasTrustedRedirect, userIdFrom } from "./policy.js";

const protectedMcp = {
  async fetch(request: Request, environment: Environment, context: { props?: unknown }): Promise<Response> {
    const userId = userIdFrom(context.props);
    if (!userId) return new Response("Forbidden", { status: 403 });
    if (!(await isWithinLimit(environment.USER_LIMITER, userId))) return tooManyRequests();
    return handleMcp(request, environment, userId);
  },
};

export const createProvider = (publicUrl: string) =>
  new OAuthProvider<Environment>({
    apiRoute: "/mcp",
    apiHandler: protectedMcp as never,
    defaultHandler: signInHandler as never,
    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    scopesSupported: ["mcp", "offline_access"],
    resourceMetadata: { resource: `${publicUrl}/mcp`, authorization_servers: [publicUrl] },
    requiredScopes: ["mcp"],
    allowPrivateUseRedirectUris: true,
    clientRegistrationCallback: ({ clientMetadata }) =>
      hasTrustedRedirect(clientMetadata.redirect_uris)
        ? undefined
        : { code: "invalid_redirect_uri", description: "This app's redirect URI is not supported yet." },
  });
