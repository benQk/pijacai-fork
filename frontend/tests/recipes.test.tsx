// — stran za verzije receptur.
// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";
import type { Material } from "../src/api/inventory";
import {
  activateRecipeVersion, createRecipeVersion, getRecipeVersion, listRecipeMaterials,
  listRecipeProducts, listRecipeVersions, RecipeApiError, saveRecipeVersion,
} from "../src/api/recipes";
import type { RecipeProduct, RecipeVersionOut, RecipeVersionSummary } from "../src/api/recipes";
import { RecipeVersions } from "../src/pages/RecipeVersions";

vi.mock("../src/api/recipes", async importOriginal => {
  const actual = await importOriginal<typeof import("../src/api/recipes")>();
  return {
    ...actual,
    listRecipeProducts: vi.fn(), listRecipeVersions: vi.fn(), getRecipeVersion: vi.fn(),
    listRecipeMaterials: vi.fn(), createRecipeVersion: vi.fn(), saveRecipeVersion: vi.fn(),
    activateRecipeVersion: vi.fn(),
  };
});

const products: RecipeProduct[] = [
  { id: 3, name: "Jabolčni sok 1 L", sku: "JS-1L", unit: "kos" },
  { id: 4, name: "Hruškov sok 1 L", sku: "HS-1L", unit: "kos" },
];
const materials: Material[] = [
  { id: 7, name: "Jabolčni koncentrat", type: "ingredient", unit: "kg" },
  { id: 8, name: "Sladkor", type: "ingredient", unit: "kg" },
];
const editableSummary: RecipeVersionSummary = {
  id: 12, version: 2, output_qty: "1000.000", active: false,
  created_at: "2026-12-05T10:15:30+01:00", used_in_orders: false, editable: true, activatable: true,
};
const editableDetail: RecipeVersionOut = {
  ...editableSummary, product_id: 3, product_name: "Jabolčni sok 1 L", product_unit: "kos",
  items: [{ material_id: 7, material_name: "Jabolčni koncentrat", material_type: "ingredient", unit: "kg", qty: "80.000" }],
};
let container: HTMLDivElement;
let root: Root;
let confirmSpy: MockInstance;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(listRecipeProducts).mockReset().mockResolvedValue(products);
  vi.mocked(listRecipeMaterials).mockReset().mockResolvedValue(materials);
  vi.mocked(listRecipeVersions).mockReset().mockResolvedValue([editableSummary]);
  vi.mocked(getRecipeVersion).mockReset().mockResolvedValue(editableDetail);
  vi.mocked(createRecipeVersion).mockReset();
  vi.mocked(saveRecipeVersion).mockReset();
  vi.mocked(activateRecipeVersion).mockReset();
  confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
  container = document.createElement("div"); document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  confirmSpy.mockRestore();
});

async function render() {
  await act(async () => root.render(<RecipeVersions />));
}
async function chooseProduct(value = "3") {
  await act(async () => {
    const control = container.querySelector<HTMLSelectElement>("#recipe-product")!;
    control.value = value;
    control.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
function button(text: string) {
  return Array.from(container.querySelectorAll("button")).find(item => item.textContent === text) as HTMLButtonElement | undefined;
}
async function click(text: string) {
  await act(async () => { button(text)?.click(); });
}
async function clickLabel(label: string) {
  await act(async () => {
    container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click();
  });
}
async function openVersion(version: number) {
  await act(async () => {
    container.querySelector<HTMLButtonElement>(`button[aria-label="Odpri verzijo ${version}"]`)!.click();
  });
}
async function type(selector: string, value: string) {
  await act(async () => {
    const control = container.querySelector<HTMLInputElement>(selector)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(control, value);
    control.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function select(selector: string, value: string) {
  await act(async () => {
    const control = container.querySelector<HTMLSelectElement>(selector)!;
    control.value = value;
    control.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
async function submit() {
  await act(async () => {
    container.querySelector("#recipe-form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

async function setupEditable(detail: RecipeVersionOut = editableDetail) {
  const summary: RecipeVersionSummary = {
    id: detail.id, version: detail.version, output_qty: detail.output_qty, active: detail.active,
    created_at: detail.created_at, used_in_orders: detail.used_in_orders,
    editable: detail.editable, activatable: detail.activatable,
  };
  vi.mocked(listRecipeVersions).mockResolvedValue([summary]);
  vi.mocked(getRecipeVersion).mockResolvedValue(detail);
  await render();
  await chooseProduct();
  await openVersion(detail.version);
}

it("naloži izdelke, verzije in prikaže datum ter status", async () => {
  vi.mocked(listRecipeVersions).mockResolvedValue([
    { ...editableSummary, id: 11, version: 1, active: true, editable: false, activatable: false, created_at: "2026-12-01T09:00:00+01:00" },
    editableSummary,
  ]);
  await render();
  expect(listRecipeProducts).toHaveBeenCalledWith(expect.any(AbortSignal));
  expect(listRecipeMaterials).toHaveBeenCalledWith(expect.any(AbortSignal));
  await chooseProduct();
  expect(listRecipeVersions).toHaveBeenCalledWith(3, expect.any(AbortSignal));
  const table = container.querySelector('table[aria-label="Verzije recepture"]')!;
  expect(table.textContent).toContain("v2"); expect(table.textContent).toContain("v1");
  expect(table.textContent).toContain("Aktivna"); expect(table.textContent).toContain("Neaktivna");
  expect(table.textContent).toContain("05. 12. 2026, 10:15");
});

it("prikaže prazno stanje brez izdelkov", async () => {
  vi.mocked(listRecipeProducts).mockResolvedValue([]);
  await render();
  expect(container.textContent).toContain("Ni izdelkov.");
  expect(container.textContent).not.toContain("Izberi izdelek za pregled receptur.");
});

it("prikaže prazno stanje, ko izdelek nima receptur", async () => {
  vi.mocked(listRecipeVersions).mockResolvedValue([]);
  await render(); await chooseProduct();
  expect(container.textContent).toContain("Izdelek nima receptur.");
});

it("ustvari novo verzijo in jo odpre za urejanje", async () => {
  const created = { ...editableDetail, id: 13, version: 3 };
  vi.mocked(listRecipeVersions).mockResolvedValueOnce([]).mockResolvedValue([{ ...editableSummary, id: 13, version: 3 }]);
  vi.mocked(createRecipeVersion).mockResolvedValue(created);
  vi.mocked(getRecipeVersion).mockResolvedValue(created);
  await render(); await chooseProduct();
  await click("Nova verzija");
  expect(createRecipeVersion).toHaveBeenCalledWith(3);
  expect(getRecipeVersion).toHaveBeenCalledWith(13, expect.any(AbortSignal));
  expect(container.textContent).toContain("Verzija 3 je ustvarjena.");
  expect(container.querySelector("#recipe-form")).not.toBeNull();
  expect(container.querySelector<HTMLInputElement>("#recipe-output-qty")!.value).toBe("1000");
  expect(button("Nova verzija")!.disabled).toBe(true);
  expect(button("Odpri osnutek")).not.toBeUndefined();
});

it("ob napaki 409 pri ustvarjanju prikaže sporočilo in osveži seznam", async () => {
  vi.mocked(listRecipeVersions).mockResolvedValue([]);
  vi.mocked(createRecipeVersion).mockRejectedValueOnce(new RecipeApiError("Za ta izdelek ni aktivne recepture.", {}, 409));
  await render(); await chooseProduct();
  await click("Nova verzija");
  expect(container.textContent).toContain("Za ta izdelek ni aktivne recepture.");
  expect(listRecipeVersions).toHaveBeenCalledTimes(2);
});

it("doda in odstrani postavko ter shrani normaliziran payload", async () => {
  vi.mocked(saveRecipeVersion).mockResolvedValue(editableDetail);
  await setupEditable();
  await click("Dodaj postavko");
  await select('select[aria-label="Surovina postavke 2"]', "8");
  await type('input[aria-label="Količina postavke 2"]', "25,5");
  await clickLabel("Odstrani postavko 1");
  expect(container.querySelectorAll('input[aria-label^="Količina postavke"]')).toHaveLength(1);
  await select('select[aria-label="Surovina postavke 1"]', "8");
  await type('input[aria-label="Količina postavke 1"]', "25,5");
  await submit();
  expect(saveRecipeVersion).toHaveBeenCalledWith(12, {
    output_qty: "1000", items: [{ material_id: 8, qty: "25.5" }],
  });
  expect(container.textContent).toContain("Spremembe recepture so shranjene.");
});

it("zavrne prazno recepturo", async () => {
  await setupEditable();
  await clickLabel("Odstrani postavko 1");
  await submit();
  expect(saveRecipeVersion).not.toHaveBeenCalled();
  expect(container.querySelector("#recipe-items-error")?.textContent).toBe("Dodaj vsaj eno postavko.");
});

it.each(["0", "-1", "1.0001", "1e2", ""])("zavrne neveljavno izhodno količino %s", async value => {
  await setupEditable();
  await type("#recipe-output-qty", value);
  await submit();
  expect(saveRecipeVersion).not.toHaveBeenCalled();
  expect(container.querySelector("#recipe-output-qty-error")).not.toBeNull();
});

it.each(["0", "-1", "1.0001", ""])("zavrne neveljavno količino postavke %s", async value => {
  await setupEditable();
  await type('input[aria-label="Količina postavke 1"]', value);
  await submit();
  expect(saveRecipeVersion).not.toHaveBeenCalled();
  expect(container.querySelector("#recipe-item-0-qty-error")).not.toBeNull();
});

it("zavrne podvojeno surovino", async () => {
  await setupEditable();
  await click("Dodaj postavko");
  await select('select[aria-label="Surovina postavke 2"]', "7");
  await type('input[aria-label="Količina postavke 2"]', "5");
  await submit();
  expect(saveRecipeVersion).not.toHaveBeenCalled();
  expect(container.textContent).toContain("Surovina je v recepturi že navedena.");
});

it("zavrne postavko brez izbrane surovine", async () => {
  await setupEditable();
  await click("Dodaj postavko");
  await type('input[aria-label="Količina postavke 2"]', "5");
  await submit();
  expect(saveRecipeVersion).not.toHaveBeenCalled();
  expect(container.querySelector("#recipe-item-1-material-error")?.textContent).toBe("Izberi surovino.");
});

it("aktivne verzije ne prikaže za urejanje", async () => {
  const active = { ...editableDetail, active: true, editable: false, activatable: false };
  const summary: RecipeVersionSummary = { ...editableSummary, active: true, editable: false, activatable: false };
  vi.mocked(listRecipeVersions).mockResolvedValue([summary]);
  vi.mocked(getRecipeVersion).mockResolvedValue(active);
  await render(); await chooseProduct(); await openVersion(2);
  expect(container.querySelector("#recipe-form")).toBeNull();
  expect(container.textContent).toContain("Aktivne verzije ni mogoče urejati.");
  expect(button("Dodaj postavko")).toBeUndefined();
  expect(button("Aktiviraj")).toBeUndefined();
});

it("uporabljene verzije ne prikaže za urejanje", async () => {
  const used = { ...editableDetail, active: false, used_in_orders: true, editable: false, activatable: false };
  const summary: RecipeVersionSummary = { ...editableSummary, used_in_orders: true, editable: false, activatable: false };
  vi.mocked(listRecipeVersions).mockResolvedValue([summary]);
  vi.mocked(getRecipeVersion).mockResolvedValue(used);
  await render(); await chooseProduct(); await openVersion(2);
  expect(container.querySelector("#recipe-form")).toBeNull();
  expect(container.textContent).toContain("Uporabljene verzije ni mogoče urejati.");
});

it("zahteva potrditev in po aktivaciji osveži stanje", async () => {
  const activated = { ...editableDetail, active: true, editable: false, activatable: false };
  const activatedSummary: RecipeVersionSummary = { ...editableSummary, active: true, editable: false, activatable: false };
  vi.mocked(listRecipeVersions).mockResolvedValueOnce([editableSummary]).mockResolvedValue([activatedSummary]);
  vi.mocked(activateRecipeVersion).mockResolvedValue(activated);
  await render(); await chooseProduct(); await openVersion(2);
  await click("Aktiviraj");
  expect(confirmSpy).toHaveBeenCalledWith("Aktiviram izbrano verzijo? Prejšnja aktivna verzija bo postala neaktivna.");
  expect(activateRecipeVersion).toHaveBeenCalledWith(12);
  expect(container.textContent).toContain("Verzija 2 je aktivirana.");
  expect(container.querySelector("#recipe-form")).toBeNull();
  expect(listRecipeVersions).toHaveBeenCalledTimes(2);
});

it("ob preklicu potrditve ne aktivira", async () => {
  confirmSpy.mockReturnValue(false);
  await setupEditable();
  await click("Aktiviraj");
  expect(activateRecipeVersion).not.toHaveBeenCalled();
  expect(container.querySelector("#recipe-form")).not.toBeNull();
});

it("prikaže napako 422 ob polju izhodne količine", async () => {
  await setupEditable();
  vi.mocked(saveRecipeVersion).mockRejectedValueOnce(new RecipeApiError("Preveri podatke recepture.", { output_qty: "Neveljavna količina." }, 422));
  await submit();
  expect(container.textContent).toContain("Preveri podatke recepture.");
  expect(container.querySelector("#recipe-output-qty-error")?.textContent).toBe("Neveljavna količina.");
});

it.each([403, 409])("ob napaki shranjevanja %s osveži podatke", async status => {
  await setupEditable();
  vi.mocked(saveRecipeVersion).mockRejectedValueOnce(new RecipeApiError("Recepture ni mogoče shraniti.", {}, status));
  await submit();
  expect(container.textContent).toContain("Recepture ni mogoče shraniti.");
  expect(listRecipeVersions).toHaveBeenCalledTimes(2);
  expect(getRecipeVersion).toHaveBeenCalledTimes(2);
});

it("prikaže napako pri nalaganju podrobnosti", async () => {
  vi.mocked(listRecipeVersions).mockResolvedValue([editableSummary]);
  vi.mocked(getRecipeVersion).mockRejectedValueOnce(new Error("Receptura ni najdena."));
  await render(); await chooseProduct(); await openVersion(2);
  expect(container.textContent).toContain("Receptura ni najdena.");
});

it("prikaže stanje nalaganja izdelkov in onemogoči izbiro", async () => {
  vi.mocked(listRecipeProducts).mockReturnValue(new Promise(() => {}));
  await render();
  expect(container.textContent).toContain("Nalaganje izdelkov");
  expect(container.querySelector<HTMLSelectElement>("#recipe-product")!.disabled).toBe(true);
});

it("prikaže stanje nalaganja verzij in onemogoči novo verzijo", async () => {
  vi.mocked(listRecipeVersions).mockReturnValue(new Promise(() => {}));
  await render(); await chooseProduct();
  expect(container.textContent).toContain("Nalaganje verzij");
  expect(button("Nova verzija")!.disabled).toBe(true);
});

it("med shranjevanjem prepreči dvojni zahtevek", async () => {
  let resolve!: (detail: RecipeVersionOut) => void;
  await setupEditable();
  vi.mocked(saveRecipeVersion).mockReturnValueOnce(new Promise<RecipeVersionOut>(done => { resolve = done; }));
  await submit();
  expect(saveRecipeVersion).toHaveBeenCalledOnce();
  expect(container.querySelector<HTMLFieldSetElement>("#recipe-form fieldset")!.disabled).toBe(true);
  expect(button("Shranjevanje …")).not.toBeUndefined();
  await submit();
  expect(saveRecipeVersion).toHaveBeenCalledOnce();
  await act(async () => resolve(editableDetail));
});

it("med aktivacijo prepreči dvojni zahtevek", async () => {
  let resolve!: (detail: RecipeVersionOut) => void;
  await setupEditable();
  vi.mocked(activateRecipeVersion).mockReturnValueOnce(new Promise<RecipeVersionOut>(done => { resolve = done; }));
  await click("Aktiviraj");
  expect(activateRecipeVersion).toHaveBeenCalledOnce();
  expect(button("Aktiviranje …")!.disabled).toBe(true);
  await click("Aktiviranje …");
  expect(activateRecipeVersion).toHaveBeenCalledOnce();
  await act(async () => resolve({ ...editableDetail, active: true, editable: false, activatable: false }));
});
