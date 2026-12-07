// — pregled, ustvarjanje, urejanje in aktivacija verzij receptur.
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Material } from "../api/inventory";
import {
  activateRecipeVersion, createRecipeVersion, getRecipeVersion, listRecipeMaterials,
  listRecipeProducts, listRecipeVersions, RecipeApiError, saveRecipeVersion,
} from "../api/recipes";
import type {
  RecipeFields, RecipeProduct, RecipeVersionOut, RecipeVersionSave, RecipeVersionSummary,
} from "../api/recipes";
import { formatDateTime } from "../dates";
import { formatDecimal, milli } from "../quantities";

type DraftItem = { materialId: string; qty: string };
type Draft = { outputQty: string; items: DraftItem[] };
type RowErrors = Record<number, { material?: string; qty?: string }>;

function inputQty(value: string): string {
  if (!/^\d+(?:\.\d+)?$/.test(value)) return value;
  return value.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

// Količino iz obrazca pretvorimo v decimalni niz brez izgube natančnosti.
function quantity(raw: string): { normalized: string; scaled: bigint } | null {
  const normalized = raw.trim().replace(",", ".");
  if (!/^\+?\d{1,9}(?:\.\d{1,3})?$/.test(normalized)) return null;
  const unsigned = normalized.replace(/^\+/, "").replace(/^0+(?=\d)/, "");
  const scaled = milli(unsigned);
  if (scaled <= 0n) return null;
  return { normalized: unsigned, scaled };
}

function toDraft(version: RecipeVersionOut): Draft {
  return {
    outputQty: inputQty(version.output_qty),
    items: version.items.length
      ? version.items.map(item => ({ materialId: String(item.material_id), qty: inputQty(item.qty) }))
      : [{ materialId: "", qty: "" }],
  };
}

export function RecipeVersions() {
  const [products, setProducts] = useState<RecipeProduct[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState("");
  const [productId, setProductId] = useState("");
  const [versions, setVersions] = useState<RecipeVersionSummary[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState("");
  const [listVersion, setListVersion] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<RecipeVersionOut | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailVersion, setDetailVersion] = useState(0);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [materialsError, setMaterialsError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [fields, setFields] = useState<RecipeFields>({});
  const [rowErrors, setRowErrors] = useState<RowErrors>({});
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activating, setActivating] = useState(false);
  const pending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const selectedProduct = products.find(item => item.id === Number(productId));
  const openDraft = versions.find(item => item.editable);

  useEffect(() => {
    const controller = new AbortController();
    setProductsLoading(true); setProductsError("");
    listRecipeProducts(controller.signal)
      .then(result => { if (!controller.signal.aborted) setProducts(result); })
      .catch(error => { if (!controller.signal.aborted) setProductsError(error instanceof Error ? error.message : "Izdelkov ni mogoče naložiti."); })
      .finally(() => { if (!controller.signal.aborted) setProductsLoading(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setMaterialsError("");
    listRecipeMaterials(controller.signal)
      .then(result => { if (!controller.signal.aborted) setMaterials(result); })
      .catch(error => { if (!controller.signal.aborted) setMaterialsError(error instanceof Error ? error.message : "Surovin ni mogoče naložiti."); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!productId) {
      setVersions([]); setVersionsLoading(false); setVersionsError("");
      return;
    }
    const controller = new AbortController();
    setVersionsLoading(true); setVersionsError("");
    listRecipeVersions(Number(productId), controller.signal)
      .then(result => { if (!controller.signal.aborted) setVersions(result); })
      .catch(error => { if (!controller.signal.aborted) setVersionsError(error instanceof Error ? error.message : "Verzij ni mogoče naložiti."); })
      .finally(() => { if (!controller.signal.aborted) setVersionsLoading(false); });
    return () => controller.abort();
  }, [productId, listVersion]);

  useEffect(() => {
    if (selectedId === null) return;
    const controller = new AbortController();
    setDetailLoading(true); setDetailError(""); setDetail(null); setDraft(null);
    getRecipeVersion(selectedId, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setDetail(result);
        if (result.editable) setDraft(toDraft(result));
      })
      .catch(error => { if (!controller.signal.aborted) setDetailError(error instanceof Error ? error.message : "Podrobnosti verzije ni mogoče naložiti."); })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [selectedId, detailVersion]);

  useEffect(() => { if (detail) heading.current?.focus(); }, [detail]);

  function selectProduct(value: string) {
    setProductId(value);
    setVersions([]); setVersionsError("");
    setSelectedId(null); setDetail(null); setDetailError(""); setDraft(null);
    setFields({}); setRowErrors({}); setError(""); setSuccess("");
  }

  function open(versionId: number) {
    setError(""); setSuccess(""); setFields({}); setRowErrors({});
    setSelectedId(versionId);
  }

  function updateItem(index: number, patch: Partial<DraftItem>) {
    setDraft(current => current ? {
      ...current,
      items: current.items.map((item, position) => position === index ? { ...item, ...patch } : item),
    } : current);
    setRowErrors(current => ({ ...current, [index]: {} }));
    setFields(current => ({ ...current, material_id: undefined, qty: undefined, items: undefined }));
    setError(""); setSuccess("");
  }

  function addItem() {
    setDraft(current => current ? { ...current, items: [...current.items, { materialId: "", qty: "" }] } : current);
    setError(""); setSuccess("");
  }

  function removeItem(index: number) {
    setDraft(current => current ? { ...current, items: current.items.filter((_, position) => position !== index) } : current);
    setRowErrors({});
    setFields(current => ({ ...current, items: undefined }));
    setError(""); setSuccess("");
  }

  function validate(current: Draft): RecipeVersionSave | null {
    const errors: RecipeFields = {};
    const rows: RowErrors = {};
    const output = quantity(current.outputQty);
    if (!output) errors.output_qty = "Vnesi pozitivno količino z največ 3 decimalnimi mesti.";
    if (!current.items.length) errors.items = "Dodaj vsaj eno postavko.";
    const seen = new Set<number>();
    const items = current.items.map((item, index) => {
      const materialId = Number(item.materialId);
      if (!item.materialId || !materials.some(material => material.id === materialId)) {
        rows[index] = { ...rows[index], material: "Izberi surovino." };
      } else if (seen.has(materialId)) {
        rows[index] = { ...rows[index], material: "Surovina je v recepturi že navedena." };
      } else {
        seen.add(materialId);
      }
      const itemQuantity = quantity(item.qty);
      if (!itemQuantity) rows[index] = { ...rows[index], qty: "Vnesi pozitivno količino z največ 3 decimalnimi mesti." };
      return { material_id: materialId, qty: itemQuantity?.normalized ?? item.qty };
    });
    setFields(errors);
    setRowErrors(rows);
    const rowProblem = Object.values(rows).some(row => row.material || row.qty);
    if (!output || Object.keys(errors).length || rowProblem) return null;
    return { output_qty: output.normalized, items };
  }

  async function create() {
    if (pending.current || !selectedProduct || creating) return;
    pending.current = true; setCreating(true); setError(""); setSuccess("");
    try {
      const created = await createRecipeVersion(selectedProduct.id);
      setDetail(created);
      setDraft(created.editable ? toDraft(created) : null);
      setSelectedId(created.id);
      setSuccess(`Verzija ${created.version} je ustvarjena.`);
      setListVersion(value => value + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Nove verzije ni mogoče ustvariti.");
      if (error instanceof RecipeApiError && (error.status === 409 || error.status === 404 || error.status === 403)) {
        setListVersion(value => value + 1);
      }
    } finally {
      pending.current = false; setCreating(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !detail || !draft || !detail.editable) return;
    const valid = validate(draft);
    if (!valid) return;
    pending.current = true; setSaving(true); setError(""); setSuccess("");
    try {
      const result = await saveRecipeVersion(detail.id, valid);
      setDetail(result);
      setDraft(result.editable ? toDraft(result) : null);
      setSuccess("Spremembe recepture so shranjene.");
      setListVersion(value => value + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Recepture ni mogoče shraniti.");
      if (error instanceof RecipeApiError) {
        setFields(error.fields);
        if (error.status === 409 || error.status === 404 || error.status === 403) {
          setListVersion(value => value + 1);
          setDetailVersion(value => value + 1);
        }
      }
    } finally {
      pending.current = false; setSaving(false);
    }
  }

  async function activate() {
    if (pending.current || !detail || !detail.activatable) return;
    if (!window.confirm("Aktiviram izbrano verzijo? Prejšnja aktivna verzija bo postala neaktivna.")) return;
    pending.current = true; setActivating(true); setError(""); setSuccess("");
    try {
      const result = await activateRecipeVersion(detail.id);
      setDetail(result);
      setDraft(null);
      setSuccess(`Verzija ${result.version} je aktivirana.`);
      setListVersion(value => value + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Aktivacija ni uspela.");
      if (error instanceof RecipeApiError && (error.status === 409 || error.status === 404 || error.status === 403)) {
        setListVersion(value => value + 1);
        setDetailVersion(value => value + 1);
      }
    } finally {
      pending.current = false; setActivating(false);
    }
  }

  const busy = creating || saving || activating;

  return <div className="users-content">
    {error && <p className="error" role="alert">{error}</p>}
    {success && <p className="success" role="status">{success}</p>}
    {productsError && <p className="error" role="alert">{productsError}</p>}
    {productsLoading && <p role="status">Nalaganje izdelkov …</p>}
    {!productsLoading && !productsError && products.length === 0 && <p>Ni izdelkov.</p>}
    <label htmlFor="recipe-product">Izdelek</label>
    <select id="recipe-product" value={productId} disabled={productsLoading || busy}
      onChange={event => selectProduct(event.target.value)}>
      <option value="">Izberi …</option>
      {products.map(item => <option key={item.id} value={item.id}>{item.name} ({item.sku}, {item.unit})</option>)}
    </select>

    {!productId && !productsLoading && !productsError && products.length > 0 && <p>Izberi izdelek za pregled receptur.</p>}

    {productId && <section aria-labelledby="recipe-versions-title">
      <div className="workspace-header">
        <h3 id="recipe-versions-title">Verzije receptur</h3>
        <button type="button" disabled={busy || versionsLoading || Boolean(openDraft)} onClick={() => void create()}>
          {creating ? "Ustvarjanje …" : "Nova verzija"}
        </button>
        {openDraft && <button type="button" className="secondary" disabled={busy} onClick={() => open(openDraft.id)}>Odpri osnutek</button>}
      </div>
      {openDraft && <p>Obstaja osnutek verzije {openDraft.version}. Odpri ga za urejanje.</p>}
      {versionsError && <p className="error" role="alert">{versionsError}</p>}
      {versionsLoading && <p role="status">Nalaganje verzij …</p>}
      {!versionsLoading && !versionsError && versions.length === 0 && <p>Izdelek nima receptur.</p>}
      {!versionsLoading && versions.length > 0 && <div className="table-scroll"><table aria-label="Verzije recepture">
        <thead><tr><th scope="col">Verzija</th><th scope="col">Nastanek</th><th scope="col">Status</th><th scope="col">Dejanje</th></tr></thead>
        <tbody>{versions.map(item => <tr key={item.id}>
          <td>v{item.version}</td>
          <td>{formatDateTime(item.created_at)}</td>
          <td>{item.active ? "Aktivna" : "Neaktivna"}{item.used_in_orders ? " (uporabljena)" : ""}</td>
          <td><button type="button" className="secondary" disabled={busy || selectedId === item.id}
            aria-label={`Odpri verzijo ${item.version}`} onClick={() => open(item.id)}>Odpri</button></td>
        </tr>)}</tbody>
      </table></div>}
    </section>}

    {detailLoading && <p role="status">Nalaganje podrobnosti …</p>}
    {detailError && <p className="error" role="alert">{detailError}</p>}
    {!detailLoading && !detailError && selectedId !== null && !detail && <p>Podrobnosti verzije ni mogoče prikazati.</p>}
    {detail && <section aria-labelledby="recipe-detail-title">
      <h3 id="recipe-detail-title" tabIndex={-1} ref={heading}>{detail.product_name} — verzija {detail.version}</h3>
      <p>Status: {detail.active ? "Aktivna" : "Neaktivna"}{detail.used_in_orders ? " — uporabljena v proizvodnih nalogih" : ""}</p>
      <p>Nastanek: {formatDateTime(detail.created_at)}</p>
      <p>Izhodna količina: {formatDecimal(detail.output_qty)} {detail.product_unit}</p>

      {!detail.editable && <section aria-labelledby="recipe-read-title">
        <h4 id="recipe-read-title">Postavke recepture</h4>
        {detail.active && <p>Aktivne verzije ni mogoče urejati. Spremembe so možne samo z novo verzijo.</p>}
        {!detail.active && detail.used_in_orders && <p>Uporabljene verzije ni mogoče urejati.</p>}
        {detail.items.length === 0 ? <p>Receptura je prazna.</p> : <div className="table-scroll"><table aria-label="Postavke recepture">
          <thead><tr><th scope="col">Surovina</th><th scope="col">Vrsta</th><th scope="col">Količina</th></tr></thead>
          <tbody>{detail.items.map(item => <tr key={item.material_id}>
            <td>{item.material_name}</td>
            <td>{item.material_type === "ingredient" ? "Surovina" : "Embalaža"}</td>
            <td>{formatDecimal(item.qty)} {item.unit}</td>
          </tr>)}</tbody>
        </table></div>}
      </section>}

      {detail.editable && draft && <form id="recipe-form" onSubmit={save}>
        <h4>Urejanje recepture</h4>
        {materialsError && <p className="error" role="alert">{materialsError}</p>}
        <fieldset disabled={busy || Boolean(materialsError)}>
          <label htmlFor="recipe-output-qty">Izhodna količina</label>
          <input id="recipe-output-qty" required inputMode="decimal" maxLength={16} value={draft.outputQty}
            aria-invalid={Boolean(fields.output_qty)} aria-describedby={fields.output_qty ? "recipe-output-qty-error" : undefined}
            onChange={event => { setDraft(current => current ? { ...current, outputQty: event.target.value } : current); setFields(current => ({ ...current, output_qty: undefined })); setError(""); setSuccess(""); }} />
          {fields.output_qty && <small id="recipe-output-qty-error" className="field-error" role="alert">{fields.output_qty}</small>}
          <p>Postavke</p>
          {fields.items && <small id="recipe-items-error" className="field-error" role="alert">{fields.items}</small>}
          {(fields.material_id || fields.qty) && <small className="field-error" role="alert">{fields.material_id ?? fields.qty}</small>}
          <div className="table-scroll"><table aria-label="Urejanje postavk recepture">
            <thead><tr><th scope="col">Surovina</th><th scope="col">Količina</th><th scope="col">Dejanje</th></tr></thead>
            <tbody>{draft.items.map((item, index) => {
              const selected = materials.find(material => material.id === Number(item.materialId));
              const row = rowErrors[index] ?? {};
              return <tr key={index}>
                <td>
                  <select aria-label={`Surovina postavke ${index + 1}`} value={item.materialId}
                    aria-invalid={Boolean(row.material)} aria-describedby={row.material ? `recipe-item-${index}-material-error` : undefined}
                    onChange={event => updateItem(index, { materialId: event.target.value })}>
                    <option value="">Izberi …</option>
                    {materials.map(material => <option key={material.id} value={material.id}>{material.name} ({material.unit})</option>)}
                  </select>
                  {row.material && <small id={`recipe-item-${index}-material-error`} className="field-error" role="alert">{row.material}</small>}
                </td>
                <td>
                  <input aria-label={`Količina postavke ${index + 1}`} inputMode="decimal" maxLength={16} value={item.qty}
                    aria-invalid={Boolean(row.qty)} aria-describedby={row.qty ? `recipe-item-${index}-qty-error` : undefined}
                    onChange={event => updateItem(index, { qty: event.target.value })} />
                  {selected && <span className="muted"> {selected.unit}</span>}
                  {row.qty && <small id={`recipe-item-${index}-qty-error`} className="field-error" role="alert">{row.qty}</small>}
                </td>
                <td><button type="button" className="danger" aria-label={`Odstrani postavko ${index + 1}`} onClick={() => removeItem(index)}>Odstrani</button></td>
              </tr>;
            })}</tbody>
          </table></div>
          <button type="button" className="secondary" onClick={addItem}>Dodaj postavko</button>
          <button type="submit">{saving ? "Shranjevanje …" : "Shrani spremembe"}</button>
        </fieldset>
      </form>}

      {detail.activatable && <button type="button" disabled={busy} onClick={() => void activate()}>
        {activating ? "Aktiviranje …" : "Aktiviraj"}
      </button>}
    </section>}
  </div>;
}
