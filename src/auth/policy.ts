const claudeHosts = new Set(["claude.ai", "claude.com"]);
const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const exactCallbacks = new Set([
  "https://chatgpt.com/connector_platform_oauth_redirect",
  "https://vscode.dev/redirect",
  "https://insiders.vscode.dev/redirect",
  "https://www.cursor.com/agents/mcp/oauth/callback",
  "cursor://anysphere.cursor-mcp/oauth/callback",
]);
const chatgptCallback = /^https:\/\/chatgpt\.com\/connector\/oauth\/[\w-]+$/;

export const isTrustedRedirect = (redirectUri: string): boolean => {
  if (!URL.canParse(redirectUri)) return false;
  if (exactCallbacks.has(redirectUri) || chatgptCallback.test(redirectUri)) return true;
  const { protocol, hostname } = new URL(redirectUri);
  if (loopbackHosts.has(hostname)) return protocol === "http:" || protocol === "https:";
  return protocol === "https:" && claudeHosts.has(hostname);
};

export const hasTrustedRedirect = (redirectUris: unknown): boolean =>
  Array.isArray(redirectUris) &&
  redirectUris.some((uri) => typeof uri === "string" && isTrustedRedirect(uri));

export const userIdFrom = (props: unknown): string | null => {
  const { githubId } = (props ?? {}) as { githubId?: unknown };
  return typeof githubId === "number" && Number.isSafeInteger(githubId) && githubId > 0 ? String(githubId) : null;
};
