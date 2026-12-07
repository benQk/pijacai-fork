// — registracija MCP orodij za delo z recepturami prek Pijacai API-ja.

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { PijacaiClient } from "./api-client.js";

const emptyInput = z.object({}).strict();
const productInput = z
  .object({
    product_id: z
      .number()
      .int()
      .positive()
      .describe("ID izdelka, pridobljen z orodjem list_recipe_products."),
  })
  .strict();

function textResult(value: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
  };
}

function errorResult(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true as const,
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message !== "") {
    return error.message;
  }
  return "Neznana napaka pri klicu Pijacai API-ja.";
}

export function registerTools(server: McpServer, client: PijacaiClient): void {
  server.registerTool(
    "list_recipe_products",
    {
      title: "Seznam izdelkov za recepture",
      description:
        "Izpiše vse izdelke, za katere je mogoče upravljati recepture. " +
        "Pokliči najprej, da pridobiš product_id za list_recipe_versions ali create_recipe_version.",
      inputSchema: emptyInput,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => {
      try {
        return textResult(await client.listRecipeProducts());
      } catch (error) {
        return errorResult(errorMessage(error));
      }
    },
  );

  server.registerTool(
    "list_recipe_versions",
    {
      title: "Seznam verzij recepture",
      description:
        "Izpiše verzije receptur za izbran izdelek (aktivna/neaktivna, ali je mogoče urejati " +
        "ali aktivirati, ali je uporabljena v proizvodnih nalogih). Uporabi za pregled pred " +
        "ustvarjanjem nove verzije.",
      inputSchema: productInput,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return textResult(await client.listRecipeVersions(args.product_id));
      } catch (error) {
        return errorResult(errorMessage(error));
      }
    },
  );

  server.registerTool(
    "create_recipe_version",
    {
      title: "Ustvari novo verzijo recepture",
      description:
        "Ustvari novo neaktivno verzijo recepture za izdelek (kopijo aktivne verzije ali prazno " +
        "verzijo 1, če recepture še ni). Verzije ne aktivira. Pokliči po pregledu z " +
        "list_recipe_versions; rezultat preveri z list_recipe_versions.",
      inputSchema: productInput,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return textResult(await client.createRecipeVersion(args.product_id));
      } catch (error) {
        return errorResult(errorMessage(error));
      }
    },
  );
}
