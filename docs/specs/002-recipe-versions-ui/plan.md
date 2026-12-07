<!-- tehnični načrt za US-16b: UI za verzije receptur. -->
# US-16b — Nova verzija receptur (uporabniški vmesnik) — tehnični načrt

- **Specifikacija:** `docs/specs/002-recipe-versions-ui/spec.md`
- **Odvisnost:** `docs/specs/001-recipe-versions-api/plan.md` (pogodba API-ja, potrjena)
- **Vloga:** samo `quality`
- **Status:** predlagan; izvedba po pregledu.

## 1. Povzetek
Dodamo frontend stran za pregled verzij receptur, ustvarjanje nove verzije, urejanje neaktivne verzije in njeno aktivacijo. Backend se ne spreminja; UI uporablja pogodbo iz 001. Spremembe so omejene na navigacijo, API klienta, stran, pomožno oblikovanje datuma in teste.

## 2. Trenutno stanje

- Navigacija in dostop sta centralizirana v `frontend/src/navigation.ts` (`pages`, `canAccess`); `frontend/src/pages/Workspace.tsx` izriše meni iz `pages` in ročno veže poti na komponente.
- Obstoječ vzorec strani: lokalno stanje + `AbortController` za branje, ročno preverjanje obrazca, slovenska sporočila, `role="status"`/`role="alert"`, osvežitev po konfliktu (`Orders.tsx`, `Batches.tsx`, `QualityMeasurements.tsx`).
- API klienti so v `frontend/src/api/*.ts`, uporabljajo `authenticatedRequest` iz `frontend/src/api/auth.ts`, napake preslikajo v `*ApiError` z `status`/`fields` (`orders.ts`, `batches.ts`, `quality.ts`).
- Količine se prikazujejo/pretvarjajo z `frontend/src/quantities.ts` (`formatDecimal`, `milli`).
- Datumi se trenutno prikazujejo ad-hoc z `new Date(...).toLocaleString("sl-SI")`; `frontend/src/dates.ts` vsebuje samo `businessToday()`. Spec zahteva prikaz po Europe/Ljubljana prek `dates.ts`.
- Za izbor surovin UI po pogodbi 001 uporablja obstoječi `GET /api/traceability/materials` (`frontend/src/api/traceability.ts` že ima `listTraceMaterials`).

## 3. Odločitve

1. **Nova stran in pot.** Dodamo `frontend/src/pages/RecipeVersions.tsx` in vnos v `navigation.ts`: pot `/recepture`, naslov `Verzije receptur`, vloga `["quality"]`, kratek opis. V `Workspace.tsx` dodamo render veje za `/recepture`.
2. **En API klient.** Dodamo `frontend/src/api/recipes.ts` po vzoru obstoječih klientov. Tipi sledijo pogodbi 001 (`ProductOption`, `RecipeVersionSummary`, `RecipeVersionOut`, `RecipeItemOut`, `RecipeVersionSave`, `RecipeItemIn`). Napake uporabijo `RecipeApiError` z `message`, `status`, `fields` in po potrebi `detail`.
3. **Datumi prek `dates.ts`.** Dodamo `formatDateTime(value: string): string`, ki formatira ISO datum v `Europe/Ljubljana` in `sl-SI` lokalizaciji (enak prikaz kot drugod, a s eksplicitnim časovnim pasom). Stran uporablja to funkcijo; obstoječih prikazov ne spreminjamo, razen če bi bila sprememba nujna.
4. **Enoten zaslon z izbiro izdelka.** Stran vsebuje: izbor izdelka, seznam verzij, podrobnosti izbrane verzije in obrazec za urejanje. To pokrije AC2–AC8 brez dodatnega routinga.
5. **Urejanje samo neaktivnih neuporabljenih verzij.** Obrazec se prikaže samo, ko `editable === true` (neaktivna in neuporabljena). Aktivne/uporabljene verzije so samo za branje; gumbov za urejanje ni (AC7).
6. **Nova verzija.** Gumb "Nova verzija" kliče `POST /products/{id}/recipe-versions`, nato osveži seznam, izbere vrnjeno verzijo in odpre urejanje. Gumb je na voljo, ko je izbran izdelek; napake (npr. 409) se prikažejo.
7. **Shranjevanje kot celota.** Obrazec ureja `output_qty` in seznam postavk v lokalnem stanju. Pred pošiljanjem preveri: izbran izdelek/verzija, `output_qty > 0`, vsaj ena postavka, vsaka postavka ima izbrano surovino, `qty > 0`, brez podvojenih surovin. Količine se normalizirajo prek `quantities.ts` (`milli`/decimalni niz) in pošljejo kot decimalni niz z največ 3 decimalkami.
8. **Aktivacija s potrditvijo.** Gumb "Aktiviraj" je viden samo pri `activatable === true`. Pred klicem uporabimo `window.confirm` z jasnim slovenskim besedilom. Po uspehu osvežimo seznam in podrobnosti.
9. **Napake in stanja.** 401 obravnava obstoječi `authenticatedRequest` (odjava). 403/404/409/422 in omrežne napake prikažemo v slovenščini; 422 poljske napake mapiramo na polja, kjer je to mogoče, sicer na splošno napako. Pri 409/404 po mutaciji osvežimo podatke.
10. **Brez novih odvisnosti.** Uporabimo obstoječe React/Vitest/Testing Library vzorce; brez novih paketov.

## 4. Pogodba API-ja (iz 001)

UI uporablja te klice:

| Akcija | Metoda in pot | Opomba |
|---|---|---|
| Izdelki | `GET /api/lookup/recipe-products` | seznam vseh izdelkov |
| Seznam verzij | `GET /api/products/{product_id}/recipe-versions` | padajoče po verziji |
| Podrobnosti | `GET /api/recipe-versions/{recipe_id}` | verzija + postavke |
| Surovine | `GET /api/traceability/materials` | obstoječ endpoint |
| Nova verzija | `POST /api/products/{product_id}/recipe-versions` | 201, neaktivna kopija/prazna v1 |
| Shrani | `POST /api/recipe-versions/{recipe_id}/save` | body `{ output_qty, items[] }` |
| Aktiviraj | `POST /api/recipe-versions/{recipe_id}/activate` | 200 |

Sheme in napake so natančno definirane v `docs/specs/001-recipe-versions-api/plan.md`, razdelek 9.

## 5. Implementacijske podrobnosti

### 5.1 Nove datoteke

- `frontend/src/api/recipes.ts` — tipi in funkcije API.
- `frontend/src/pages/RecipeVersions.tsx` — stran.
- `frontend/tests/recipes-api.test.ts` — testi API klienta.
- `frontend/tests/recipes.test.tsx` — testi strani.

### 5.2 Spremenjene datoteke

- `frontend/src/navigation.ts` — nova stran `/recepture` za vlogo `quality`.
- `frontend/src/pages/Workspace.tsx` — uvoz in render `RecipeVersions`.
- `frontend/src/dates.ts` — `formatDateTime` za Europe/Ljubljana.
- `frontend/src/style.css` — samo če bo potrebna majhna prilagoditev obstoječih razredov (brez vizualnega preoblikovanja).

### 5.3 API klient (`recipes.ts`)

Predlagane funkcije:

- `listRecipeProducts(signal?)`
- `listRecipeVersions(productId, signal?)`
- `getRecipeVersion(recipeId, signal?)`
- `createRecipeVersion(productId)`
- `saveRecipeVersion(recipeId, data)`
- `activateRecipeVersion(recipeId)`

`RecipeApiError` naj ohrani `status` in `fields` (`output_qty`, indeksirane napake postavk po potrebi kot splošna napaka). Za 422 iz FastAPI razberi `detail` seznam; za 409/404/403/401 string `detail`.

### 5.4 Stran (`RecipeVersions.tsx`)

Stanje:

- izbor izdelka (`productId`) in naloženi izdelki;
- seznam verzij in stanje nalaganja/napake;
- izbrana verzija/podrobnosti;
- osnutek urejanja (`outputQty`, `items`) samo za editable verzijo;
- zastavice `loading*`, `saving`, `activating`, `creating`, sporočila.

Vedenje:

- ob mountu naloži izdelke;
- ob spremembi izdelka naloži verzije in počisti podrobnosti/osnutek;
- ob izbiri verzije naloži podrobnosti; če je editable, napolni osnutek;
- "Nova verzija" ustvari verzijo, ponovno naloži seznam, odpre novo verzijo;
- "Shrani" pošlje celoten osnutek, nato osveži podrobnosti/seznam;
- "Aktiviraj" zahteva potrditev, nato osveži seznam/podrobnosti;
- ob napaki 403/404/409 po mutaciji prikaže napako in osveži seznam.

UI elementi:

- `select` za izdelek;
- tabela verzij: verzija, datum (`formatDateTime`), status, dejanje "Odpri";
- gumb "Nova verzija" ob izbranem izdelku;
- kartica/podrobnosti verzije: izdelek, verzija, status, datum, output_qty;
- tabela postavk; v bralnem načinu samo prikaz (`formatDecimal` + enota);
- v urejanju: input za output_qty, vrstice s select surovine + qty + gumb odstrani, gumb "Dodaj postavko", gumb "Shrani spremembe";
- gumb "Aktiviraj" samo za `activatable`.

Dostopnost/UX:

- `aria-label` na tabelah/akcijah;
- napake pri poljih z `aria-invalid`/`aria-describedby`;
- gumbi disabled med nalaganjem/shranjevanjem/aktivacijo;
- fokus na naslov podrobnosti po odprtju (po vzoru obstoječih strani).

### 5.5 Validacija v UI

Pred klicem `saveRecipeVersion`:

- `output_qty` mora biti veljavno decimalno število > 0, največ 3 decimalke, največ 9 mest pred vejico (skladno z `Quantity`).
- Vsaj ena postavka.
- Vsaka postavka ima veljavno `material_id`.
- Vsaka `qty` > 0, največ 3 decimalke.
- Brez podvojenih surovin.

Napake prikažemo ob poljih; API ostane vir resnice.

## 6. Testna strategija

### 6.1 API testi (`frontend/tests/recipes-api.test.ts`)

Po vzoru `quality-api.test.ts`:

- klici uporabljajo `authenticatedRequest` (JWT), pravilne URL-je, metode in `cache`/`signal` kjer je relevantno;
- `saveRecipeVersion` pošlje `output_qty` in `items` kot JSON;
- `createRecipeVersion`/`activateRecipeVersion` sta POST brez telesa ali s praznim telesom po implementaciji;
- 422 mapira poljske napake;
- 401 sproži odjavo (`unauthorizedEvent`);
- 403/404/409 ohranijo status in sporočilo;
- omrežna napaka vrne razumljivo slovensko sporočilo.

### 6.2 UI testi (`frontend/tests/recipes.test.tsx`)

Po vzoru `quality.test.tsx` / `orders.test.tsx`:

- naloži izdelke in verzije; prikaže številko, datum, status;
- prikaže prazno stanje brez izdelka/verzij;
- "Nova verzija" ustvari verzijo, osveži seznam in odpre urejanje;
- urejanje dovoli dodajanje/odstranjevanje postavk in spremembo količin;
- lokalna validacija zavrne prazno recepturo in količine <= 0;
- shrani pokliče API z normaliziranimi količinami;
- aktivacija zahteva potrditev; preklic ne pokliče API;
- po aktivaciji se seznam osveži in status prikaže neaktivno za prejšnjo/aktivno za novo;
- aktivna/uporabljena verzija ne prikaže obrazca za urejanje;
- prikaže napake 409/422/403;
- ob napaki po mutaciji osveži podatke;
- med shranjevanjem/aktivacijo prepreči dvojni submit.

### 6.3 Ročna preveritev

Po dogovoru/specu: Playwright MCP preveri glavni tok na strani (izbor izdelka, nova verzija, urejanje, aktivacija). V tem koraku samo planiramo; izvedba ob implementaciji.

## 7. Tveganja in odprta vprašanja

1. **Format datuma.** `dates.ts` trenutno nima formaterja. Dodati je treba minimalno funkcijo brez vpliva na obstoječe strani.
2. **Decimalni vnos.** UI mora sprejeti vejico/piko in poslati veljaven niz; `quantities.ts` že pokriva pretvorbo, a je treba paziti na prikaz obstoječih vrednosti iz API-ja.
3. **Podvojene surovine v UI.** Select mora preprečiti/zaznati duplikate pred POST, sicer bo API vrnil 422.
4. **Dolgi seznami.** Pri veliko izdelkih/surovinah je navaden `select` dovolj (obstoječ vzorec); iskanje ni del MVP te zgodbe.
5. **Odvisnost od 001.** Brez zagnanega backend endpointa UI ne more delovati end-to-end; testi frontend bodo mockali API.

## 8. Izven obsega

- Backend spremembe, migracije in spremembe API pogodbe.
- Primerjava verzij, zgodovina sprememb, brisanje receptur.
- Ponovna aktivacija starejše verzije.
- Posplošen refactor datuma po celotni aplikaciji.
