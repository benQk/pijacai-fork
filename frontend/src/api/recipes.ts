// — branje, ustvarjanje, urejanje in aktivacija verzij receptur.
import { authenticatedRequest } from "./auth";
import type { Material } from "./inventory";

export type RecipeProduct = { id: number; name: string; sku: string; unit: string };
export type RecipeItemOut = {
  material_id: number; material_name: string;
  material_type: "ingredient" | "packaging"; unit: string; qty: string;
};
export type RecipeVersionSummary = {
  id: number; version: number; output_qty: string; active: boolean; created_at: string;
  used_in_orders: boolean; editable: boolean; activatable: boolean;
};
export type RecipeVersionOut = RecipeVersionSummary & {
  product_id: number; product_name: string; product_unit: string; items: RecipeItemOut[];
};
export type RecipeItemIn = { material_id: number; qty: string };
export type RecipeVersionSave = { output_qty: string; items: RecipeItemIn[] };
export type RecipeFields = Partial<Record<"output_qty" | "items" | "material_id" | "qty", string>>;

export class RecipeApiError extends Error {
  constructor(message: string, public fields: RecipeFields = {}, public status?: number) { super(message); }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await authenticatedRequest(path, options);
  } catch (error) {
    if (error instanceof TypeError) throw new RecipeApiError("Povezava s strežnikom ni uspela.");
    throw error;
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 422 && Array.isArray(body?.detail)) {
      const fields: RecipeFields = {};
      for (const item of body.detail) {
        const field: unknown = item.loc?.[item.loc.length - 1];
        if (field === "output_qty" || field === "items" || field === "material_id" || field === "qty") {
          fields[field] = item.type === "value_error" && typeof item.msg === "string" ? item.msg : "Preveri vneseno vrednost.";
        }
      }
      throw new RecipeApiError("Preveri podatke recepture.", fields, 422);
    }
    throw new RecipeApiError(typeof body?.detail === "string" ? body.detail : "Zahtevek ni uspel. Poskusi znova.", {}, response.status);
  }
  if (body === null) throw new RecipeApiError("Neveljaven odgovor strežnika.");
  return body as T;
}

export function listRecipeProducts(signal?: AbortSignal): Promise<RecipeProduct[]> {
  return request("/lookup/recipe-products", { signal, cache: "no-store" });
}
export function listRecipeVersions(productId: number, signal?: AbortSignal): Promise<RecipeVersionSummary[]> {
  return request(`/products/${productId}/recipe-versions`, { signal, cache: "no-store" });
}
export function getRecipeVersion(recipeId: number, signal?: AbortSignal): Promise<RecipeVersionOut> {
  return request(`/recipe-versions/${recipeId}`, { signal, cache: "no-store" });
}
export function listRecipeMaterials(signal?: AbortSignal): Promise<Material[]> {
  return request("/traceability/materials", { signal, cache: "no-store" });
}
export function createRecipeVersion(productId: number): Promise<RecipeVersionOut> {
  return request(`/products/${productId}/recipe-versions`, { method: "POST" });
}
export function saveRecipeVersion(recipeId: number, data: RecipeVersionSave): Promise<RecipeVersionOut> {
  return request(`/recipe-versions/${recipeId}/save`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
}
export function activateRecipeVersion(recipeId: number): Promise<RecipeVersionOut> {
  return request(`/recipe-versions/${recipeId}/activate`, { method: "POST" });
}
