// — branje in validacija okoljskih spremenljivk MCP strežnika.

export interface PijacaiConfig {
  apiUrl: string;
  agentEmail: string;
  agentPassword: string;
  requestTimeoutMs: number;
}

export const DEFAULT_API_URL = "http://localhost:8001";
export const REQUEST_TIMEOUT_MS = 10_000;

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function requireEnv(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (value === undefined || value.trim() === "") {
    throw new ConfigError(`Manjka okoljska spremenljivka ${name}.`);
  }
  return value;
}

function validateApiUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ConfigError("Neveljaven PIJACAI_API_URL: pričakovan je veljaven URL.");
  }

  if (url.protocol === "http:") {
    const host = url.hostname.toLowerCase();
    if (host !== "localhost" && host !== "127.0.0.1") {
      throw new ConfigError(
        "PIJACAI_API_URL prek http je dovoljen samo za localhost ali 127.0.0.1. Za druge naslove uporabi https.",
      );
    }
  } else if (url.protocol !== "https:") {
    throw new ConfigError(
      "PIJACAI_API_URL mora uporabljati http://localhost, http://127.0.0.1 ali https://.",
    );
  }

  return raw.trim().replace(/\/+$/, "");
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): PijacaiConfig {
  const rawApiUrl = env.PIJACAI_API_URL;
  const apiUrl = validateApiUrl(
    rawApiUrl !== undefined && rawApiUrl.trim() !== "" ? rawApiUrl : DEFAULT_API_URL,
  );

  return {
    apiUrl,
    agentEmail: requireEnv(env, "PIJACAI_AGENT_EMAIL"),
    agentPassword: requireEnv(env, "PIJACAI_AGENT_PASSWORD"),
    requestTimeoutMs: REQUEST_TIMEOUT_MS,
  };
}
