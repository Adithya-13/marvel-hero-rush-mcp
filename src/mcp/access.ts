const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const isAllowedLocalRequest = (request: Request, allowUnauthenticated: string | undefined): boolean =>
  allowUnauthenticated === "true" && localHosts.has(new URL(request.url).hostname) && !request.headers.has("origin");
