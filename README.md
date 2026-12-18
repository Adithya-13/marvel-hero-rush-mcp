# Marvel Hero Rush MCP

An MCP server for the Marvel Hero Rush trading card game. Connect it to your AI app and ask about cards and rules, track your collection, build decks, check draw odds, practice opening hands and review your matches.

```
https://mhr-strategy.aditputrafirmansyah.workers.dev/mcp
```

There is nothing to download. Add the URL to your AI app and sign in with GitHub. Each GitHub account has its own private collection, decks and match history.

## Let your AI agent install it

Paste this into Claude Code, Codex, Gemini CLI, Cursor or another coding agent:

```
Install the Marvel Hero Rush MCP server for me. Follow the "Instructions for AI agents" section in https://github.com/Adithya-13/marvel-hero-rush-mcp
```

## Install it yourself

### Claude app

Add a custom connector with the URL above, then connect and sign in.

### Claude Code

```bash
claude mcp add --transport http --scope user mhr https://mhr-strategy.aditputrafirmansyah.workers.dev/mcp
```

Start `claude`, run `/mcp`, choose `mhr` and authenticate.

### Codex

```bash
codex mcp add mhr --url https://mhr-strategy.aditputrafirmansyah.workers.dev/mcp
```

```bash
codex mcp login mhr
```

### Gemini CLI

```bash
gemini mcp add --transport http --scope user mhr https://mhr-strategy.aditputrafirmansyah.workers.dev/mcp
```

Start `gemini` and run `/mcp auth mhr`.

### ChatGPT

Where your plan allows custom MCP servers, add one with the URL above and choose OAuth.

### Cursor

Add this to `~/.cursor/mcp.json`, then sign in from the MCP settings:

```json
{
  "mcpServers": {
    "mhr": { "url": "https://mhr-strategy.aditputrafirmansyah.workers.dev/mcp" }
  }
}
```

### VS Code and other apps

Add a remote server with type `http` (Streamable HTTP) and the URL above. Sign-in uses OAuth with dynamic client registration.

The server accepts sign-in callbacks on `localhost` and from Claude, ChatGPT, Cursor and VS Code. If another app reports an unsupported redirect URI, open an issue with the app name and its callback URL.

## Try it

- "Find green level 3 cards with a counter effect."
- "Add two copies of BP01-032 to my collection."
- "Save this deck and tell me which cards I am missing."
- "Deal me a practice hand from my deck and coach me on the mulligan."

## Instructions for AI agents

Follow these steps when a user asks you to install this server.

1. Identify the app you are running in. Ask the user if you cannot tell.
2. Check whether a server named `mhr` is already configured. If it points to another URL, ask before replacing it.
3. Add the server using the matching section above:
   - name: `mhr`
   - transport: Streamable HTTP, not SSE or stdio
   - URL: `https://mhr-strategy.aditputrafirmansyah.workers.dev/mcp`
   - no API key or custom header
4. Keep every other server in the user's configuration unchanged.
5. Start the sign-in, or tell the user the exact command to run. The user must approve access and sign in to GitHub in their own browser. Never ask for their password, a code or a token.
6. Ask the user to restart the app or start a new session if the tools do not appear.
7. Verify with a read-only call: `cards_search` with `{"query": "Hulk", "limit": 3}`. Installation is complete when it returns cards.

Do not clone this repository to install the hosted server. Cloning is only needed for self-hosting.

When using the tools:

- Call `collection_change` only after the user confirms the cards. It adds to existing quantities, so never repeat a call without checking `collection_list`.
- `deck_save` overwrites a deck with the same name. Check `deck_list` first.

## Tools

| Tool | Purpose |
|---|---|
| `cards_search`, `card_get` | Find cards and read their full text in English and Indonesian |
| `rules_search` | Search the Comprehensive Rules |
| `collection_list`, `collection_change` | View and update owned cards |
| `deck_list`, `deck_get`, `deck_save` | Build decks and check legality and missing cards |
| `draw_odds`, `draw_hand` | Calculate odds and practice opening hands |
| `match_log`, `match_list` | Record games and find recurring mistakes |

## Privacy

The server stores your GitHub user ID, collection, decks and match history. It does not request access to your repositories or keep your GitHub token. The server operator can access the database, so do not put sensitive information in match notes. To have your data deleted, open an issue from the same GitHub account.

## Run your own server

This needs Node.js 22.12 or later and pnpm.

```bash
git clone https://github.com/Adithya-13/marvel-hero-rush-mcp.git
```

```bash
cd marvel-hero-rush-mcp && pnpm install && pnpm sync && cp .dev.vars.example .dev.vars && pnpm migrate
```

```bash
pnpm dev
```

The local server runs at `http://localhost:8787/mcp` without sign-in. `pnpm sync` downloads card data from the official API. The rules text is not included: to enable `rules_search`, save your copy of the Comprehensive Rules as `data/rules.txt`.

To deploy to your own Cloudflare account, replace the D1 and KV IDs and `PUBLIC_URL` in `wrangler.jsonc`. Create a GitHub OAuth app with `<PUBLIC_URL>/callback` as its callback URL, and set the `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` secrets with `pnpm exec wrangler secret put`. Then run `pnpm exec wrangler d1 migrations apply DB --remote` and `pnpm run deploy`.

Run `pnpm test` and `pnpm typecheck` before sending a change.

## Disclaimer

This is an unofficial fan project, not affiliated with or endorsed by Marvel or Jason. Marvel Hero Rush, its card text and its rules belong to their respective owners.
