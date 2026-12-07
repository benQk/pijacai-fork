// — vstopna točka MCP strežnika Pijacai prek stdio transporta.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import type { PijacaiConfig } from "./config.js";
import { ConfigError, loadConfig } from "./config.js";
import { PijacaiClient } from "./api-client.js";
import { registerResources } from "./resources.js";
import { registerTools } from "./tools.js";

const SERVER_NAME = "pijacai-mcp-server";
const SERVER_VERSION = "0.1.0";

async function main(): Promise<void> {
  let config: PijacaiConfig;
  try {
    config = loadConfig();
  } catch (error) {
    const message =
      error instanceof ConfigError ? error.message : "Neveljavna konfiguracija strežnika.";
    console.error(`Pijacai MCP strežnik se ni zagnal: ${message}`);
    process.exit(1);
  }

  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  const client = new PijacaiClient(config);

  registerResources(server);
  registerTools(server, client);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Pijacai MCP strežnik je pripravljen (stdio).");
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error && error.message !== "" ? error.message : "neznana napaka";
  console.error(`Pijacai MCP strežnik se je ustavil: ${message}`);
  process.exit(1);
});
