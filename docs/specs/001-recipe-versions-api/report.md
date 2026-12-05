<!-- — poročilo o izvedbi US-16a: verzije receptur prek API-ja. -->
# US-16a — Verzije receptur prek API-ja — poročilo

- **Načrt:** `docs/specs/001-recipe-versions-api/plan.md`
- **Naloge:** `docs/specs/001-recipe-versions-api/tasks.md`
- **Obseg:** samo `backend`; frontend se v tej nalogi ne spreminja.

## 1. Kaj je bilo dodano ali spremenjeno

### Model in migracija

- `backend/app/models/production.py`: `Recipe` ima novo polje `created_at`
  (`DateTime(timezone=True)`, `server_default=func.now()`).
- `backend/alembic/versions/0006_recipe_created_at.py`: nova migracija
  `0006_recipe_created_at` z `down_revision = "0005_quality_measurements"`.
  `upgrade()` doda neprazno kolono `created_at`, `downgrade()` jo odstrani.
- `docs/03-podatkovni-model.md`: `created_at` dodan v tabelo `recipe` in v ER
  diagram `RECIPE`.

### API in sheme

- `backend/app/schemas/recipes.py`: nove sheme `RecipeItemIn`,
  `RecipeVersionSave`, `RecipeItemOut`, `RecipeVersionSummary` in
  `RecipeVersionOut`. Vhodne sheme zavrnejo neznana polja, prazne postavke in
  podvojene surovine.
- `backend/app/api/recipes.py`: nov router z omejitvijo na vlogo `quality`:
  - `GET /api/lookup/recipe-products` — vsi izdelki, tudi brez recepture;
  - `GET /api/products/{product_id}/recipe-versions` — verzije padajoče z
    `created_at`, `used_in_orders`, `editable` in `activatable`;
  - `GET /api/recipe-versions/{recipe_id}` — podrobnosti z izdelkom in
    postavkami;
  - `POST /api/products/{product_id}/recipe-versions` — kopija aktivne
    recepture kot neaktivna nova verzija; pri izdelku brez verzij prazna
    neaktivna v1 z `output_qty = 1.000`; pri verzijah brez aktivne `409`;
  - `POST /api/recipe-versions/{recipe_id}/save` — urejanje samo neaktivne
    in neuporabljene verzije, v eni transakciji;
  - `POST /api/recipe-versions/{recipe_id}/activate` — aktivacija najnovejše
    neuporabljene neprazne verzije; prejšnja aktivna se deaktivira v isti
    transakciji.
  - Unikatnostne kršitve (`23505`) se pretvorijo v `409` brez delnih zapisov.
  - Zaklep izdelka je samo pri aktivaciji; pri ustvarjanju enoličnost rešuje
    baza.
- `backend/app/main.py`: registriran `recipes_router`.
- Za izbor surovin se uporablja obstoječi
  `GET /api/traceability/materials`; nov endpoint za surovine ni bil dodan.

### Testi

- `backend/tests/test_recipes.py`: 59 testov za branje, ustvarjanje,
  shranjevanje, validacijo, aktivacijo, vloge, `401` primere, transakcijske
  napake in regresijo nalogov.
- `backend/tests/test_roles.py`: seznam dovoljenih poti dopolnjen s šestimi
  novimi potmi.

### Dokumentacija

- `docs/specs/001-recipe-versions-api/plan.md` in `tasks.md`: potrjene
  odločitve in stanje nalog.
- Ta `report.md`.

## 2. Rezultati ukazov

### Uspešno izvedeno

| Ukaz | Rezultat |
|---|---|
| `docker compose up -d --build backend` | uspešno; vsebniki `db`, `backend`, `frontend` zdravi |
| `docker compose exec -T backend pip install -q --timeout 120 -r requirements-dev.txt` | uspešno |
| `docker compose exec -T backend alembic upgrade head` | uspešno; brez novih korakov |
| `docker compose exec -T backend alembic current` | `0006_recipe_created_at (head)` |
| `docker compose exec -T backend pytest tests/test_recipes.py -q --postgres` | **59 passed** |
| `docker compose exec -T backend pytest -q --postgres` | **690 passed** |
| `ruff check .` (lokalno, `backend/`) | **All checks passed** |
| `docker compose exec -T backend ruff check .` po kopiranju `pyproject.toml` v vsebnik | **All checks passed** |
| `npm.cmd run lint` (lokalno, `frontend/`) | uspešno |

Opomba: `pytest` je prikazal eno `DeprecationWarning` iz `starlette`
(`anyio.abc.BlockingPortal`); ne vpliva na rezultat.

### Ni bilo izvedeno in zakaj

- **Frontend testi in `npm run build`:** frontend se ni spreminjal; naloga 12
  tega ne zahteva. Frontend lint je bil vseeno izveden in je uspešen.
- **`alembic downgrade`:** ni bil izveden, ker bi odstranil kolono z morebitnimi
  podatki v razvojni bazi; AGENTS.md prepoveduje uničujoče baze brez
  odobritve. `upgrade` in trenutna revizija sta potrjena.
- **Playwright:** glej razdelek 5.

## 3. Kaj je šlo narobe in kaj je bilo treba popraviti

1. **Docker na začetku ni bil zagnan.** Ukazi `docker compose` niso delovali,
   dokler uporabnik ni zagnal Docker Desktopa.
2. **Prvo nameščanje razvojnih odvisnosti je padlo** zaradi
   `ReadTimeoutError` pri `pip`. Ponovitev z `--timeout 120` je uspela.
3. **Prvi zagon ciljnih testov:** 58 uspešnih, 1 neuspešen. Test je nepravilno
   klical `db.get(Recipe, product_id)`; popravljeno na preverjanje števila
   aktivnih receptur. Nato 59/59.
4. **Prvi zagon celotnih testov:** 689 uspešnih, 1 neuspešen. `test_roles.py`
   ni poznal novih poti; seznam je bil dopolnjen. Nato 690/690.
5. **`ruff` v vsebniku je sprva javil 14 napak v `tests/test_traceability.py`.**
   Vzrok ni koda, ampak to, da `Dockerfile` ne kopira `pyproject.toml`, zato
   v vsebniku niso veljale `per-file-ignores`. Po ročnem kopiranju
   `pyproject.toml` v vsebnik je `ruff check .` uspešen. Lokalni `ruff` je bil
   uspešen ves čas.
6. **Uporabnik je moral posredovati** samo pri zagonu Dockerja; za kodo ni bilo
   potrebno dodatno posredovanje.

## 4. Uporaba skillov

### `add-api-endpoint`

- Skill je bil naložen prek orodja `skill`.
- Uporabljeni so bili njegovi vzorci: nov router v `app/api/`, `APIRouter`
  s prefiksom `/api`, `Depends(get_db)`, `require_roles`, `PathId`,
  `selectinload`/`joinedload`, ločevanje `404`/`409`/`422`, slovenska
  sporočila in transakcijsko čiščenje ob `IntegrityError`.
- Pomagalo je predvsem: struktura routerja, način preverjanja vlog in
  opozorilo, da se ne dodaja novega endpointa za obstoječe podatke.
- Pomanjkljivosti: skill omenja `frontend/src/navigation.tsx`, dejanska
  datoteka je `frontend/src/navigation.ts`; navaja, da so količine cela
  števila v tisočinah, medtem ko projekt za recepture uporablja
  `Decimal`/`numeric(12,3)`. Skill ne omenja, da je treba ob novih poteh
  dopolniti `backend/tests/test_roles.py`.

### `write-tests`

- Orodje `skill` skilla ni našlo: `Skill "write-tests" not found`.
  Uporabljen je bil ročno `.agents/skills/write-tests/SKILL.md`.
- Uporabljeni so bili vzorci: `inventory_db`, `--postgres`, `TestClient`,
  `create_access_token`, `401` primeri (manjkajoča, neveljavna, potekla,
  neaktivna prijava), parametrizacija vlog in preverjanje stanja baze po
  zavrnitvi.
- Pomagalo je: organizacija fixture in poudarek na tem, da se po neuspešnem
  klicu preveri nespremenjeno stanje.
- Pomanjkljivost: skill ni na seznamu skills v `opencode.json`/sistemu, zato
  ga orodje ne ponudi. Manjka tudi opozorilo, da je treba ob novih poteh
  posodobiti `test_roles.py`.

## 5. Playwright

Playwright ni bil uporabljen. Naloga je backend-only: ni novih ali
spremenjenih frontend strani, komponent ali tokov. Vse vedenje je bilo
preverjeno prek FastAPI `TestClient` v `backend/tests/test_recipes.py`.
Uporaba brskalnika bi bila smiselna šele ob nalogi `002-recipe-versions-ui`,
ko bi obstajal uporabniški vmesnik za recepture.

## 6. Odprta vprašanja in predlogi

1. **CI ne teče s `--postgres`.** Obstoječi CI kliče `pytest` brez zastavice,
   zato se integracijski testi (tudi novi `test_recipes.py`) v CI preskočijo.
   Predlagam storitev PostgreSQL v CI in `pytest --postgres`.
2. **`Dockerfile` ne kopira `pyproject.toml`.** Zato `ruff` v vsebniku ne
   uporablja `per-file-ignores` in javlja lažne napake. Predlagam kopiranje
   `pyproject.toml` v vsebnik ali ločen razvojni testni image.
3. **Razvojne odvisnosti niso v imageu.** Po vsakem `--build` je treba ročno
   zagnati `pip install -r requirements-dev.txt`. Predlagam ločen
   `requirements-dev` korak v testnem imageu ali bind mount.
4. **`alembic downgrade` ni preverjen.** Predlagam preverjanje v začasni bazi
   ali izrecno odobritev za razvojno bazo.
5. **Skill `add-api-endpoint`** naj popravi pot `navigation.tsx` →
   `navigation.ts`, odpravi trditev o celoštevilskih količinah za recepture in
   doda korak “posodobi `tests/test_roles.py`”.
6. **Skill `write-tests`** naj bo registriran med skills, da ga orodje `skill`
   najde; dodati mu velja opozorilo o `test_roles.py`.
7. **Frontend še nima UI za recepture.** Naslednja naloga `002-recipe-versions-ui`
   bo morala uporabiti novi API in takrat tudi Playwright ter frontend build.
