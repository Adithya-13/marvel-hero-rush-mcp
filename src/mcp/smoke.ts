import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const url = new URL(process.argv[2] ?? "http://localhost:8787/mcp");
const client = new Client({ name: "smoke", version: "0.0.0" });
await client.connect(new StreamableHTTPClientTransport(url));

const { tools } = await client.listTools();
console.log(tools.map((tool) => tool.name).join(", "));

for (const [name, args] of [
  ["collection_list", { query: "Winter Soldier" }],
  ["deck_list", {}],
  ["rules_search", { query: "50 Characters", limit: 2 }],
] as const) {
  const result = await client.callTool({ name, arguments: args });
  console.log(name, (result.content as { text: string }[])[0]?.text.slice(0, 500));
}

await client.close();
