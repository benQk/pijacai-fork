// — zahtevki za verzije receptur.
// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readToken, saveToken, unauthorizedEvent } from "../src/api/auth";
import {
  activateRecipeVersion, createRecipeVersion, getRecipeVersion, listRecipeMaterials,
  listRecipeProducts, listRecipeVersions, saveRecipeVersion,
} from "../src/api/recipes";

const fetchMock = vi.fn<typeof fetch>();
const base = import.meta.env.VITE_API_URL || "http://localhost:8001/api";
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); sessionStorage.clear(); saveToken("quality-token"); });
afterEach(() => { sessionStorage.clear(); vi.unstubAllGlobals(); });
function respond(body: unknown, status = 200) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
}

it("bere izdelke z JWT, signalom preklica in brez predpomnilnika", async () => {
  respond([{ id: 3, name: "Jabolčni sok 1 L", sku: "JS-1L", unit: "kos" }]);
  const controller = new AbortController();
  await listRecipeProducts(controller.signal);
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe(`${base}/lookup/recipe-products`);
  expect(options?.signal).toBe(controller.signal);
  expect(options?.cache).toBe("no-store");
  expect(new Headers(options?.headers).get("Authorization")).toBe("Bearer quality-token");
});

it("bere verzije in podrobnosti z JWT ter brez predpomnilnika", async () => {
  const controller = new AbortController();
  respond([{ id: 12, version: 2, output_qty: "1000.000", active: false, created_at: "2026-12-05T10:15:30+01:00", used_in_orders: false, editable: true, activatable: true }]);
  await listRecipeVersions(3, controller.signal);
  let [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe(`${base}/products/3/recipe-versions`);
  expect(options?.signal).toBe(controller.signal);
  expect(options?.cache).toBe("no-store");
  expect(new Headers(options?.headers).get("Authorization")).toBe("Bearer quality-token");

  respond({ id: 12, product_id: 3, product_name: "Jabolčni sok 1 L", product_unit: "kos", version: 2, output_qty: "1000.000", active: false, created_at: "2026-12-05T10:15:30+01:00", used_in_orders: false, editable: true, activatable: true, items: [] });
  await getRecipeVersion(12, controller.signal);
  [url, options] = fetchMock.mock.calls[1];
  expect(url).toBe(`${base}/recipe-versions/12`);
  expect(options?.cache).toBe("no-store");
});

it("bere surovine prek obstoječega endpointa sledljivosti", async () => {
  respond([{ id: 7, name: "Jabolčni koncentrat", type: "ingredient", unit: "kg" }]);
  await listRecipeMaterials();
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe(`${base}/traceability/materials`);
  expect(options?.cache).toBe("no-store");
});

it("ustvari novo verzijo kot POST brez telesa", async () => {
  respond({ id: 13, version: 3 }, 201);
  expect(await createRecipeVersion(3)).toEqual({ id: 13, version: 3 });
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe(`${base}/products/3/recipe-versions`);
  expect(options?.method).toBe("POST");
  expect(options?.body).toBeUndefined();
  expect(new Headers(options?.headers).get("Authorization")).toBe("Bearer quality-token");
});

it("shrani celotno recepturo kot JSON z normaliziranimi količinami", async () => {
  respond({ id: 12, version: 2 });
  const data = { output_qty: "1000.5", items: [{ material_id: 7, qty: "80.25" }, { material_id: 8, qty: "25" }] };
  await saveRecipeVersion(12, data);
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe(`${base}/recipe-versions/12/save`);
  expect(options?.method).toBe("POST");
  expect(JSON.parse(options?.body as string)).toEqual(data);
  expect(new Headers(options?.headers).get("Content-Type")).toBe("application/json");
  expect(new Headers(options?.headers).get("Authorization")).toBe("Bearer quality-token");
});

it("aktivira verzijo kot POST brez telesa", async () => {
  respond({ id: 12, version: 2, active: true });
  await activateRecipeVersion(12);
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe(`${base}/recipe-versions/12/activate`);
  expect(options?.method).toBe("POST");
  expect(options?.body).toBeUndefined();
});

it("422 preslika napake na polja recepture", async () => {
  respond({ detail: [
    { loc: ["body", "output_qty"], type: "value_error", msg: "Količina mora biti večja od 0." },
    { loc: ["body", "items"], type: "too_short", msg: "invalid" },
    { loc: ["body", "items", 0, "material_id"], type: "value_error", msg: "Surovina ne obstaja." },
    { loc: ["body", "items", 1, "qty"], type: "decimal_max_places", msg: "invalid" },
    { loc: ["body", "items", 2, "extra"], type: "extra_forbidden", msg: "invalid" },
  ] }, 422);
  await expect(saveRecipeVersion(12, { output_qty: "0", items: [] })).rejects.toMatchObject({
    status: 422,
    message: "Preveri podatke recepture.",
    fields: {
      output_qty: "Količina mora biti večja od 0.",
      items: "Preveri vneseno vrednost.",
      material_id: "Surovina ne obstaja.",
      qty: "Preveri vneseno vrednost.",
    },
  });
});

it.each([403, 404, 409])("ohrani poslovno napako %s", async status => {
  respond({ detail: "Receptura ni najdena." }, status);
  await expect(getRecipeVersion(12)).rejects.toMatchObject({ status, message: "Receptura ni najdena." });
});

it.each([
  () => listRecipeProducts(),
  () => listRecipeVersions(3),
  () => getRecipeVersion(12),
  () => listRecipeMaterials(),
  () => createRecipeVersion(3),
  () => saveRecipeVersion(12, { output_qty: "1", items: [{ material_id: 7, qty: "1" }] }),
  () => activateRecipeVersion(12),
])("ob 401 odstrani žeton in sproži odjavo", async action => {
  respond({ detail: "Prijava ni veljavna." }, 401);
  const listener = vi.fn(); window.addEventListener(unauthorizedEvent, listener);
  try {
    await expect(action()).rejects.toThrow("Prijava je potekla ali ni veljavna.");
    expect(readToken()).toBeNull(); expect(listener).toHaveBeenCalledOnce();
  } finally { window.removeEventListener(unauthorizedEvent, listener); }
});

it("omrežno napako prikaže razumljivo", async () => {
  fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await expect(listRecipeProducts()).rejects.toThrow("Povezava s strežnikom ni uspela.");
});

it("zavrne prazen uspešen odgovor", async () => {
  respond(null);
  await expect(getRecipeVersion(12)).rejects.toThrow("Neveljaven odgovor strežnika.");
});
