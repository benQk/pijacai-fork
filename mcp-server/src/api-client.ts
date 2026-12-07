// — HTTP odjemalec za obstoječi Pijacai API (prijava in žeton samo v pomnilniku).

import type { PijacaiConfig } from "./config.js";

export interface ProductOption {
  id: number;
  name: string;
  sku: string;
  unit: string;
}

export interface RecipeVersionSummary {
  id: number;
  version: number;
  output_qty: string;
  active: boolean;
  created_at: string;
  used_in_orders: boolean;
  editable: boolean;
  activatable: boolean;
}

export interface RecipeItem {
  material_id: number;
  material_name: string;
  material_type: string;
  unit: string;
  qty: string;
}

export interface RecipeVersion extends RecipeVersionSummary {
  product_id: number;
  product_name: string;
  product_unit: string;
  items: RecipeItem[];
}

const MSG_INVALID_INPUT = "Neveljavni podatki zahteve.";
const MSG_UNAUTHORIZED = "Prijava ni uspela ali seja ni veljavna. Preveri poverilnice agenta.";
const MSG_FORBIDDEN = "Dostop zavrnjen (potrebna vloga quality).";
const MSG_NOT_FOUND = "Zahtevani vir ni bil najden.";
const MSG_CONFLICT =
  "Konflikt stanja (npr. verzija/receptura se je spremenila). Poskusi znova ali osveži seznam.";
const MSG_SERVER_ERROR = "Strežnik Pijacai trenutno ni dosegljiv ali je prišlo do napake.";
const MSG_NETWORK =
  "Povezava do Pijacai API-ja ni uspela ali je potekla (preveri PIJACAI_API_URL in zagon backenda).";
const MSG_BAD_RESPONSE = "Strežnik Pijacai je vrnil neveljaven odgovor.";
const MSG_LOGIN_NO_TOKEN = "Prijava ni uspela: strežnik ni vrnil žetona.";

export class PijacaiApiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "PijacaiApiError";
    this.status = status;
  }
}

function messageForStatus(status: number): string {
  if (status === 400 || status === 422) {
    return MSG_INVALID_INPUT;
  }
  if (status === 401) {
    return MSG_UNAUTHORIZED;
  }
  if (status === 403) {
    return MSG_FORBIDDEN;
  }
  if (status === 404) {
    return MSG_NOT_FOUND;
  }
  if (status === 409) {
    return MSG_CONFLICT;
  }
  if (status >= 500 && status <= 599) {
    return MSG_SERVER_ERROR;
  }
  return `Zahteva ni uspela (HTTP ${status}).`;
}

async function discardBody(response: Response): Promise<void> {
  try {
    await response.text();
  } catch {
    // Telesa ne beležimo in ne razkrijemo; napaka branja ni pomembna.
  }
}

export class PijacaiClient {
  private readonly baseUrl: string;
  private readonly email: string;
  private readonly password: string;
  private readonly timeoutMs: number;
  private token: string | null = null;

  constructor(config: PijacaiConfig) {
    this.baseUrl = config.apiUrl;
    this.email = config.agentEmail;
    this.password = config.agentPassword;
    this.timeoutMs = config.requestTimeoutMs;
  }

  async listRecipeProducts(): Promise<ProductOption[]> {
    return this.request<ProductOption[]>("/api/lookup/recipe-products", "GET");
  }

  async listRecipeVersions(productId: number): Promise<RecipeVersionSummary[]> {
    return this.request<RecipeVersionSummary[]>(
      `/api/products/${productId}/recipe-versions`,
      "GET",
    );
  }

  async createRecipeVersion(productId: number): Promise<RecipeVersion> {
    return this.request<RecipeVersion>(`/api/products/${productId}/recipe-versions`, "POST");
  }

  private async ensureToken(forceLogin = false): Promise<string> {
    if (this.token !== null && !forceLogin) {
      return this.token;
    }
    await this.login();
    if (this.token === null) {
      throw new PijacaiApiError(MSG_LOGIN_NO_TOKEN, 401);
    }
    return this.token;
  }

  private async login(): Promise<void> {
    const response = await this.fetchWithTimeout("/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ email: this.email, password: this.password }),
    });

    if (!response.ok) {
      await discardBody(response);
      throw new PijacaiApiError(messageForStatus(response.status), response.status);
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new PijacaiApiError(MSG_BAD_RESPONSE, response.status);
    }

    const accessToken =
      typeof payload === "object" && payload !== null
        ? (payload as { access_token?: unknown }).access_token
        : undefined;
    if (typeof accessToken !== "string" || accessToken === "") {
      throw new PijacaiApiError(MSG_LOGIN_NO_TOKEN, response.status);
    }
    this.token = accessToken;
  }

  private async request<T>(path: string, method: "GET" | "POST"): Promise<T> {
    let response = await this.authorizedFetch(path, method);

    if (response.status === 401) {
      await discardBody(response);
      this.token = null;
      response = await this.authorizedFetch(path, method, true);
    }

    if (!response.ok) {
      await discardBody(response);
      throw new PijacaiApiError(messageForStatus(response.status), response.status);
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new PijacaiApiError(MSG_BAD_RESPONSE, response.status);
    }
  }

  private async authorizedFetch(
    path: string,
    method: "GET" | "POST",
    forceLogin = false,
  ): Promise<Response> {
    const token = await this.ensureToken(forceLogin);
    return this.fetchWithTimeout(path, {
      method,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    });
  }

  private async fetchWithTimeout(path: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await fetch(`${this.baseUrl}${path}`, { ...init, signal: controller.signal });
    } catch {
      throw new PijacaiApiError(MSG_NETWORK);
    } finally {
      clearTimeout(timer);
    }
  }
}
