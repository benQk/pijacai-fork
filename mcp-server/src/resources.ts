// — registracija MCP virov z dokumentacijo Pijacai (podatkovni model in pogodba API-ja).

import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

const moduleDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(moduleDir, "..", "..");
const dataModelPath = resolve(repoRoot, "docs", "03-podatkovni-model.md");
const recipePlanPath = resolve(
  repoRoot,
  "docs",
  "specs",
  "001-recipe-versions-api",
  "plan.md",
);

async function readMarkdown(path: string, label: string): Promise<string> {
  try {
    return await readFile(path, "utf8");
  } catch {
    throw new Error(
      `Vira ${label} ni mogoče prebrati. Preveri, da je dokumentacija prisotna v mapi docs.`,
    );
  }
}

function extractSection(markdown: string, sectionNumber: string, label: string): string {
  const lines = markdown.split(/\r?\n/);
  const sectionStart = new RegExp(`^##\\s+${sectionNumber}\\.(\\s|$)`);
  const heading = /^##\s+/;
  const start = lines.findIndex((line) => sectionStart.test(line));
  if (start === -1) {
    throw new Error(
      `V dokumentaciji ni razdelka ${sectionNumber} (${label}). Preveri vsebino docs/specs/001-recipe-versions-api/plan.md.`,
    );
  }
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (heading.test(lines[index])) {
      end = index;
      break;
    }
  }
  return `${lines.slice(start, end).join("\n").trimEnd()}\n`;
}

export function registerResources(server: McpServer): void {
  server.registerResource(
    "data-model",
    "pijacai://docs/data-model",
    {
      description: "Podatkovni model aplikacije Pijacai (docs/03-podatkovni-model.md).",
      mimeType: "text/markdown",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "text/markdown",
          text: await readMarkdown(dataModelPath, "podatkovnega modela"),
        },
      ],
    }),
  );

  server.registerResource(
    "recipe-api",
    "pijacai://docs/recipe-api",
    {
      description:
        "Pogodba API-ja za verzije receptur (razdelek 9 v docs/specs/001-recipe-versions-api/plan.md).",
      mimeType: "text/markdown",
    },
    async (uri) => {
      const plan = await readMarkdown(recipePlanPath, "pogodbe API-ja za recepture");
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/markdown",
            text: extractSection(plan, "9", "pogodba API-ja za recepture"),
          },
        ],
      };
    },
  );
}
