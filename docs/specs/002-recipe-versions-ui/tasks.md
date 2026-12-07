<!-- naloge za izvedbo US-16b po načrtu. -->
# US-16b — Nova verzija receptur (uporabniški vmesnik) — naloge

- **Načrt:** `docs/specs/002-recipe-versions-ui/plan.md`
- **Specifikacija:** `docs/specs/002-recipe-versions-ui/spec.md`
- **Odvisnost:** API iz `001-recipe-versions-api` mora biti na voljo.
- **Vloga:** samo `quality`

## Pregled

| # | Naloga | Pogoj | Skill |
|---|---|---|---|
| 1 | Datum/čas helper v `dates.ts` | AC2 | `write-tests` (po potrebi) |
| 2 | API klient `api/recipes.ts` | AC2-AC7 | `add-api-endpoint` ni; frontend |
| 3 | Navigacija in route | AC1 | - |
| 4 | Stran `RecipeVersions.tsx` — branje | AC1, AC2, AC8 | - |
| 5 | Ustvarjanje nove verzije | AC3, AC5 | - |
| 6 | Urejanje in shranjevanje | AC4, AC5, AC7 | - |
| 7 | Aktivacija | AC6, AC7 | - |
| 8 | Testi API klienta | AC2-AC7 | `write-tests` |
| 9 | Testi UI | AC1-AC8 | `write-tests` |
| 10 | Končno preverjanje | vsi | - |

---

## Naloga 1 — Datum/čas helper

**Pogoj:** AC2.

**Datoteke:**
- `frontend/src/dates.ts`
- morebitni test, če obstaja vzorec za `dates.ts` (ni obstoječega testa)

**Koraki:**
1. Dodaj `formatDateTime(value: string): string`.
2. Format naj uporablja `timeZone: "Europe/Ljubljana"` in slovensko lokalizacijo (`sl-SI`) ter prikaže datum in uro.
3. Ne spreminjaj `businessToday()`.
4. Če formatiranje pade na neveljaven datum, vrni vhodni niz ali varen fallback brez exceptiona.

**Done when:** funkcija je na voljo za stran verzij; obstoječi uvoz `businessToday` ostane nespremenjen.

## Naloga 2 — API klient `recipes.ts`

**Pogoj:** AC2–AC7.

**Datoteke:**
- `frontend/src/api/recipes.ts` (nova)

**Koraki:**
1. Definiraj tipe po pogodbi 001: `RecipeProduct`, `RecipeVersionSummary`, `RecipeItemOut`, `RecipeVersionOut`, `RecipeItemIn`, `RecipeVersionSave`.
2. Dodaj `RecipeApiError` z `message`, `status`, `fields`.
3. Uporabi `authenticatedRequest` in vzorec `request<T>` kot v `quality.ts`/`batches.ts`.
4. Implementiraj:
   - `listRecipeProducts(signal?)` -> `GET /lookup/recipe-products`
   - `listRecipeVersions(productId, signal?)` -> `GET /products/${productId}/recipe-versions`
   - `getRecipeVersion(recipeId, signal?)` -> `GET /recipe-versions/${recipeId}`
   - `listRecipeMaterials(signal?)` -> `GET /traceability/materials` (reuse obstoječe pogodbe)
   - `createRecipeVersion(productId)` -> `POST /products/${productId}/recipe-versions`
   - `saveRecipeVersion(recipeId, data)` -> `POST /recipe-versions/${recipeId}/save`
   - `activateRecipeVersion(recipeId)` -> `POST /recipe-versions/${recipeId}/activate`
5. 422: mapiraj `output_qty`/`items`/`material_id`/`qty` kjer mogoče; sicer splošno sporočilo "Preveri podatke recepture."
6. 409/403/404/400: uporabi `detail` string ali varno privzeto sporočilo.
7. Omrežna napaka: "Povezava s strežnikom ni uspela." Neveljaven JSON: "Neveljaven odgovor strežnika."

**Done when:** klient pokrije vse klice iz pogodbe 001 in vrača tipizirane podatke.

## Naloga 3 — Navigacija in route

**Pogoj:** AC1.

**Datoteke:**
- `frontend/src/navigation.ts`
- `frontend/src/pages/Workspace.tsx`

**Koraki:**
1. V `pages` dodaj vnos:
   - `path: "/recepture"`
   - `title: "Verzije receptur"`
   - `roles: ["quality"]`
   - kratek slovenski opis
2. V `Workspace.tsx` uvozi `RecipeVersions`.
3. V renderju strani dodaj pogoj za `page.path === "/recepture"`.
4. Ne spreminjaj obstoječih poti/vlog.

**Done when:** quality vidi povezavo v meniju; druge vloge je ne vidijo; neposreden dostop je blokiran z obstoječim 403 zaslonom.

## Naloga 4 — Stran: branje in stanje

**Pogoj:** AC1, AC2, AC8.

**Datoteke:**
- `frontend/src/pages/RecipeVersions.tsx` (nova)

**Koraki:**
1. Ustvari komponento `RecipeVersions()`.
2. Naloži izdelke ob mountu (`listRecipeProducts`).
3. Prikaži izbirnik izdelka; ob spremembi naloži verzije.
4. Prikaži stanja: nalaganje, prazno ("Ni izdelkov." / "Izdelek nima receptur."), napaka.
5. Prikaži tabelo verzij: verzija, datum (`formatDateTime`), status aktivna/neaktivna, gumb Odpri.
6. Ob odprtju naloži podrobnosti verzije (`getRecipeVersion`).
7. Prikaži podrobnosti: izdelek, verzija, status, datum nastanka, izhodna količina, postavke.
8. Uporabi `formatDecimal` za količine in enote iz podatkov.
9. Poskrbi za `AbortController` pri branju in čiščenje ob unmountu/spremembi izbire.

**Done when:** quality lahko izbere izdelek, vidi seznam verzij in podrobnosti izbrane verzije.

## Naloga 5 — Ustvarjanje nove verzije

**Pogoj:** AC3, AC5.

**Datoteke:**
- `frontend/src/pages/RecipeVersions.tsx`

**Koraki:**
1. Dodaj gumb "Nova verzija", aktiven ko je izbran izdelek in ni ustvarjanja v teku.
2. Kliči `createRecipeVersion(productId)`.
3. Po uspehu osveži seznam verzij, izberi vrnjeno verzijo in naloži podrobnosti v urejevalnem načinu.
4. Ob napaki prikaži sporočilo (posebej 409).
5. Prepreči dvojni klik med ustvarjanjem.

**Done when:** nova verzija nastane prek API-ja in se odpre za urejanje.

## Naloga 6 — Urejanje in shranjevanje

**Pogoj:** AC4, AC5, AC7.

**Datoteke:**
- `frontend/src/pages/RecipeVersions.tsx`

**Koraki:**
1. Osnutek urejanja drži samo za verzijo, kjer `editable === true`.
2. Polja: `outputQty` in seznam postavk (`material_id`, `qty`).
3. Naloži materiale prek `listRecipeMaterials` (obstoječi traceability endpoint) za select.
4. Dodaj akciji "Dodaj postavko" in "Odstrani".
5. Lokalna validacija pred shranjevanjem:
   - output qty > 0, veljaven decimalni vnos (max 3 decimalke)
   - vsaj ena postavka
   - vsaka postavka ima material in qty > 0
   - brez podvojenih material_id
6. Količine pretvori/normaliziraj s `quantities.ts` (`milli` za preverjanje > 0, `formatDecimal` ni za payload; payload naj bo decimalni niz brez izgube, npr. normaliziran iz vnosa).
7. Kliči `saveRecipeVersion(recipeId, payload)`.
8. Po uspehu osveži podrobnosti in seznam; prikaži status uspeha.
9. Pri 422 prikaži poljske napake; pri 403/404/409 prikaži napako in osveži.
10. Aktivne/uporabljene verzije prikaži samo za branje brez kontrol za urejanje.

**Done when:** uporabnik lahko spremeni sestavo neaktivne verzije in jo shrani; neveljaven vnos je blokiran.

## Naloga 7 — Aktivacija

**Pogoj:** AC6, AC7.

**Datoteke:**
- `frontend/src/pages/RecipeVersions.tsx`

**Koraki:**
1. Gumb "Aktiviraj" pokaži samo, ko `activatable === true`.
2. Pred klicem `window.confirm("Aktiviram izbrano verzijo? Prejšnja aktivna verzija bo postala neaktivna.")`.
3. Ob preklicu ne naredi ničesar.
4. Ob potrditvi kliči `activateRecipeVersion(recipeId)`.
5. Po uspehu osveži seznam in podrobnosti; prikaži uspešno sporočilo.
6. Ob napaki prikaži sporočilo in osveži podatke.
7. Med aktivacijo onemogoči dvojni klik.

**Done when:** aktivacija deluje samo za aktivabilno verzijo in UI po njej pokaže pravilna stanja.

## Naloga 8 — Testi API klienta

**Pogoj:** AC2–AC7.
**Skill:** `write-tests`.

**Datoteke:**
- `frontend/tests/recipes-api.test.ts` (nova)

**Koraki:**
1. Mockaj `fetch` in session token kot v obstoječih API testih.
2. Pokrij vse funkcije klienta (URL, metoda, headers, body, signal/cache).
3. Pokrij 401 odjavo, 422 mapiranje, 409/404/403 sporočila, omrežno napako, neveljaven JSON.
4. Preveri, da `saveRecipeVersion` pošlje normaliziran payload.

**Done when:** testi pokrijejo pogodbo in napake klienta.

## Naloga 9 — Testi UI

**Pogoj:** AC1–AC8.
**Skill:** `write-tests`.

**Datoteke:**
- `frontend/tests/recipes.test.tsx` (nova)
- po potrebi `frontend/tests/workspace.test.tsx` samo če je treba potrditi meni/dostop

**Koraki:**
1. Render strani z mockanim API modulom.
2. Test: naloži izdelke, izbere izdelek, prikaže seznam verzij.
3. Test: prikaže prazno stanje.
4. Test: "Nova verzija" ustvari verzijo in odpre urejanje.
5. Test: urejanje doda/odstrani postavko in shrani pravilen payload.
6. Test: validacija zavrne prazno recepturo, qty <= 0, output_qty <= 0, podvojeno surovino.
7. Test: aktivna/uporabljena verzija nima urejevalnih kontrol.
8. Test: aktivacija s confirm=true pokliče API in osveži; confirm=false ne pokliče.
9. Test: napake 409/422/403 se prikažejo.
10. Test: loading stanja in disabled gumbi med pending operacijami.

**Done when:** UI testi pokrijejo acceptance criteria in glavne napake.

## Naloga 10 — Končno preverjanje

**Pogoj:** vsi AC.

**Koraki:**
1. Zaženi `npm test` v `frontend/` (ali ciljne teste, nato celoto).
2. Zaženi `npm run lint` v `frontend/`.
3. Zaženi `npm run build` v `frontend/`.
4. Če je okolje zagnano in API na voljo, preveri glavni tok s Playwright MCP (quality uporabnik).
5. Poročaj dejansko izvedene ukaze in rezultate.

**Done when:** lint, testi in build so zeleni; morebitni neizvedeni koraki so jasno navedeni.
