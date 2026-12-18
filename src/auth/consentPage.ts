import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";

export const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export const consentPage = (details: ConsentDescription, redirectHost: string, handle: string): string => `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connect to Marvel Hero Rush MCP</title>
<body style="font-family: system-ui; max-width: 32rem; margin: 3rem auto; padding: 0 1rem">
<h1>Let ${escapeHtml(details.clientName)} use your Marvel Hero Rush data?</h1>
<p>This app name is not verified. Access will be sent to <strong>${escapeHtml(redirectHost)}</strong>.</p>
<p>Continue only if you just started this sign-in yourself. The server stores your GitHub user ID, collection, decks and match history.</p>
<form method="post">
  <input type="hidden" name="handle" value="${escapeHtml(handle)}">
  <button name="decision" value="approve">Allow and sign in with GitHub</button>
  <button name="decision" value="deny">Deny</button>
</form>
</body>`;
