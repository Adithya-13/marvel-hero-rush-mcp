import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import catalog from "../../data/cards.json" with { type: "json" };
import rules from "../../data/rules.txt";
import type { Card } from "../cards/schema.js";
import type { Environment } from "../environment.js";
import { createServer } from "./server.js";

export const handleMcp = async (request: Request, environment: Environment, userId: string): Promise<Response> => {
  if (new URL(request.url).pathname !== "/mcp") return new Response("Not found", { status: 404 });
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const server = createServer({ store: { db: environment.DB, userId }, catalog: catalog as Card[], rules });
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
};
