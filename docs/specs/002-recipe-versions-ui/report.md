# Poročilo – US-16b (002-recipe-versions-ui)

- **Datum:** 2026-12-07
- **Obseg:** frontend UI za verzije receptur; backend se ni spreminjal.
- **Git:** brez `git add`, `git commit` ali `git push`.
- **Zaščitenе datoteke:** niso bile spremenjene.

## 1. Kaj je dodano ali spremenjeno

### Nove datoteke

- `frontend/src/api/recipes.ts` – tipiziran API klient za izdelke, verzije,
  podrobnosti, surovine, ustvarjanje, shranjevanje in aktivacijo; mapiranje
  napak `401/403/404/409/422` v `RecipeApiError`.
- `frontend/src/pages/RecipeVersions.tsx` – stran z izbiro izdelka, seznamom
  verzij, podrobnostmi, urejanjem osnutka in aktivacijo.
- `frontend/tests/recipes-api.test.ts` – 19 testov API klienta.
- `frontend/tests/recipes.test.tsx` – 30 testov strani.
- `frontend/tests/dates.test.ts` – 3 testi `formatDateTime` (tudi poletni čas
  in neveljaven datum).

### Spremenjene datoteke

- `frontend/src/dates.ts` – dodan `formatDateTime(value)` z
  `Europe/Ljubljana` in `sl-SI`; `businessToday()` nespremenjen.
- `frontend/src/navigation.ts` – nova stran `/recepture`, naslov
  `Verzije receptur`, vloga samo `quality`.
- `frontend/src/pages/Workspace.tsx` – uvoz in render `RecipeVersions`.
- `frontend/tests/workspace.test.tsx` – dodana pot `/recepture` v pravice
  vloge `quality`, naslov strani in mock komponente.

### Vedenje, dodano v UI

- Aktivna/uporabljena verzija je samo za branje; obrazca za urejanje ni.
- Če obstaja osnutek, je gumb **Nova verzija** onemogočen in prikaže se
  **Odpri osnutek**. To je bilo izrecno zahtevano v navodilih za Playwright;
  v `spec.md`/`plan.md` ni bilo zapisano.
- Urejanje omogoča dodajanje/odstranjevanje postavk, spreminjanje količin in
  izhodne količine; količine se preverjajo s `milli` in prikazujejo s
  `formatDecimal` iz `quantities.ts`.
- Validacija pred pošiljanjem: vsaj ena postavka, izbrana surovina, količine
  `> 0`, največ 3 decimalke, brez podvojenih surovin.
- Napake strežnika (`409`, `422`, `403`, `404`) se prikažejo v slovenščini;
  pri `422` se poljske napake prikažejo ob poljih, kjer je mogoče.
- Aktivacija zahteva `window.confirm`; po uspehu se seznam in podrobnosti
  osvežijo.

## 2. Zagnani ukazi in rezultati

Vsi frontend ukazi so bili zagnani v `frontend/`. Ker PowerShell 5.1 blokira
`npm.ps1`, je bil uporabljen `npm.cmd`.

| Ukaz | Rezultat |
|---|---|
| `npm.cmd run lint` (po nalogi 1) | uspešno |
| `npm.cmd test -- dates` | 3/3 uspešno |
| `npm.cmd run lint` (po nalogi 2) | uspešno |
| `npm.cmd run lint` + `npm.cmd test -- workspace` (po nalogi 3) | lint uspešno, 54/54 testov |
| `npm.cmd run lint` + `npm.cmd test -- workspace` (po nalogah 4–7) | lint uspešno, 54/54 testov |
| `npm.cmd run lint` + `npm.cmd test -- recipes-api` (po nalogi 8) | lint uspešno, 19/19 testov |
| `npm.cmd run lint` + `npm.cmd test -- recipes` (po nalogi 9) | prvi zagon 45/49; 4 padli, po popravkih 49/49 |
| Končni `npm.cmd run lint` | uspešno |
| Končni `npm.cmd test` | 411/411 testov, 19 datotek |
| Prvi `npm.cmd run build` | neuspešno: `tests/recipes.test.tsx(54,3): TS2322` (`confirmSpy` tip) |
| Končni `npm.cmd run build` | uspešno: `tsc --noEmit` + Vite build (52 modulov) |

**Niso bili zagnani:**

- Backend `ruff check .` in `pytest` – backend se po navodilih ni spreminjal.
- `npm run dev` – uporabljen je bil Docker frontend, ki ga je zagnal
  uporabnik.
- `git add/commit/push` – po navodilih prepovedano.

## 3. Kaj je šlo narobe in kje je bilo treba posredovati

1. **PowerShell execution policy** je blokirala `npm.ps1`. Rešitev: uporaba
   `npm.cmd`.
2. **Napake pri ustvarjanju niso bile vidne.** Prvotna stran je `error` in
   `success` prikazovala samo znotraj bloka podrobnosti verzije. Ko je
   ustvarjanje vrnilo `409`, podrobnosti še ni bilo, zato sporočilo ni bilo
   prikazano. Popravek: sporočila so premaknjena na vrh strani. Test
   `ob napaki 409 pri ustvarjanju ...` je napako odkril.
3. **Test za odstranjevanje postavke** je klikal po besedilu `Odstrani
   postavko 1`, dejanski gumb pa ima besedilo `Odstrani` in `aria-label`.
   Popravek: test uporablja `button[aria-label="..."]`.
4. **Test med shranjevanjem** je preverjal `button.disabled`, gumb pa je
   onemogočen prek `fieldset`. Popravek: test preverja `fieldset.disabled`.
5. **TypeScript tip `confirmSpy`** v testu je bil preširok. Popravek:
   `MockInstance` iz `vitest`.
6. **Uporabnikovo posredovanje pri MCP/Playwright:**
   - potrditev ustvarjanja osnutka,
   - potrditev urejanja in shranjevanja,
   - potrditev aktivacije.
7. **Obstoječa seja v brskalniku.** Playwright je odprl stran že prijavljeno
   kot `agent` (vloga `quality`), zato prijavnega obrazca ni bilo. Poverilnic
   nisem vpisoval in jih nisem ugibal.
8. **Playwright `browser_handle_dialog`** je po kliku na **Aktiviraj**
   javil, da ni več modalnega stanja, čeprav se je potrditveno okno prikazalo.
   Aktivacija je kljub temu uspela; UI je pokazal uspeh.

## 4. Uporaba skillov

Orodje `skill` je **našlo oba** skilla:

- `write-tests` – na voljo in uporabljen.
- `add-api-endpoint` – na voljo, vendar vsebinsko ni bil uporabljen, ker se
  backend ni spreminjal. Prebran je bil za potrditev, da frontend ne potrebuje
  novih backend poti; pogodba je vzeta iz `001-recipe-versions-api/plan.md`.

### Kaj je bilo pri `write-tests` uporabno

- Branje reference `frontend/tests/quality-api.test.ts`,
  `frontend/tests/quality.test.tsx` in `frontend/tests/batches-api.test.ts`.
- Vzorec mockanja `fetch`, `sessionStorage`, `unauthorizedEvent` in
  `RecipeApiError`.
- Vzorec testiranja strani z `act`, `createRoot`, `IS_REACT_ACT_ENVIRONMENT`.
- Poudarek na mejnih količinah (`0`, negativno, 4 decimalke) in datumih
  (`Europe/Ljubljana`, poletni čas).
- Zagon najprej ciljnih testov, nato celotne suite.

### Kaj je manjkalo ali je bilo nenatančno

- Skill navaja `frontend/tests/batches-api.test.tsx`, dejanska datoteka je
  `frontend/tests/batches-api.test.ts`.
- Skill ne omenja, da je v PowerShell 5.1 treba uporabiti `npm.cmd`.
- Skill ne pokriva posebnosti testiranja potrditvenih dialogov
  (`window.confirm`) v jsdom/Playwright.
- `add-api-endpoint` je backend-only in ne pomaga pri frontend pogodbi; to je
  smiselno, a bi lahko imel kazalec na 001 pogodbo.

## 5. Uporaba MCP strežnika `pijacai`

Skupaj **6 klicev**:

1. `pijacai_list_recipe_products` z `{}` → en izdelek:
   `Jabolčni sok 1 L`, `id=1`.
2. `pijacai_list_recipe_versions` s `{product_id: 1}` →
   `v1`, `active=true`, `used_in_orders=true`; najnovejša verzija je aktivna,
   zato ustvarjanje ne vrne `409`.
3. `pijacai_create_recipe_version` s `{product_id: 1}` (po potrditvi) →
   `id=3382`, `version=2`, `active=false`, `editable=true`,
   `activatable=true`, 3 postavke (koncentrat 80 kg, sladkor 25 kg,
   plastenka 1000 kos).
4. `pijacai_list_recipe_versions` s `{product_id: 1}` → potrditev:
   `v2` neaktivna/uredljiva, `v1` aktivna/uporabljena.
5. `pijacai_list_recipe_versions` s `{product_id: 1}` po shranjevanju →
   `v2` še vedno neaktivna/uredljiva, `v1` aktivna.
6. `pijacai_list_recipe_versions` s `{product_id: 1}` po aktivaciji →
   `v2` aktivna/neurejljiva, `v1` neaktivna/uporabljena.

V odgovorih ni bilo poverilnic ali žetonov.

**Omejitev:** `list_recipe_versions` ne vrača postavk recepture (le
`create_recipe_version` jih je vrnil ob ustvarjanju), zato same količine
(`26.000 kg`) po shranjevanju ni bilo mogoče potrditi z
`list_recipe_versions`. Potrjena je bila prek odgovora
`POST /recipe-versions/3382/save` v Playwrightovem omrežnem dnevniku.

## 6. Uporaba Playwrighta

- Odprt `http://localhost:5174`; obstoječa seja `agent` (quality), brez vnosa
  poverilnic.
- Preverjeno: v navigaciji je **Verzije receptur**.
- Izbran izdelek **Jabolčni sok 1 L**; prikazani sta `v2` (Neaktivna) in `v1`
  (Aktivna, uporabljena).
- Preverjeno: **Nova verzija** je onemogočen, prikazan je **Odpri osnutek**.
- Osnutek odprt: obrazec z izhodno količino `1000`, postavkami
  `80 kg`, `25 kg`, `1000 kos` in gumbom **Aktiviraj**.
- Po potrditvi spremenjena količina **Sladkor 25 → 26 kg** in shranjena.
  UI: **“Spremembe recepture so shranjene.”**
- Omrežni odgovor `POST /api/recipe-versions/3382/save` je vseboval
  `Sladkor qty: "26.000"`.
- Po potrditvi aktivacije: UI **“Verzija 2 je aktivirana.”**, `v2` Aktivna,
  `v1` Neaktivna (uporabljena); obrazec za urejanje izginil, prikaz je samo
  za branje.
- Konzola brskalnika: **0 napak**.
- Kaj ni uspelo: prijavni obrazec ni bil prikazan zaradi obstoječe seje;
  `browser_handle_dialog` je javil napako, a je bila aktivacija uspešna.

## 7. Odprta vprašanja in predlogi

1. **AGENTS.md:** dodati opombo, da je v PowerShell 5.1 treba uporabiti
   `npm.cmd` (ali `npm.cmd run lint`), ker `npm.ps1` blokira execution policy.
2. **AGENTS.md / spec:** uskladiti `navigation.ts` (dejansko) proti
   `navigation.tsx` (v `spec.md`).
3. **write-tests:** popraviti pot reference iz
   `frontend/tests/batches-api.test.tsx` na `frontend/tests/batches-api.test.ts`.
4. **Spec/plan:** dodati pravilo, da se ob obstoječem osnutku **Nova verzija**
   onemogoči in ponudi **Odpri osnutek**; trenutno je to samo v navodilih za
   Playwright, ne v specifikaciji.
5. **MCP:** dodati orodje za podrobnosti verzije (npr.
   `get_recipe_version`) ali v `list_recipe_versions` vključiti postavke, da
   je mogoče potrditi tudi količine brez brskalnika.
6. **Playwright:** dokumentirati ravnanje s `window.confirm`; v tem okolju je
   dialog po kliku izginil, `browser_handle_dialog` pa ni imel več stanja.
7. **Datumi:** `dates.test.ts` je bil dodan kljub temu, da je bil v nalogi 1
   test opcijski; priporočam, da ostane kot regresijski test.
