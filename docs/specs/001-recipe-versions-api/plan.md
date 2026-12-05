<!-- — tehnični načrt za US-16a: verzije receptur prek API-ja. -->
# US-16a – Nova verzija receptur (API) – tehnični načrt

- **Specifikacija:** `docs/specs/001-recipe-versions-api/spec.md`
- **Nadaljevanje:** `002-recipe-versions-ui`
- **Vloga:** samo `quality`
- **Status:** potrjen; izvedba po `tasks.md` je odobrena, vključno z migracijo.

## 1. Povzetek

Dodamo ločen API za upravljanje verzij receptur. Obstajajoči modeli
`recipe`, `recipe_item` in `production_order.recipe_id` že podpirajo
verzioniranje, zato ne uvajamo nove domene podatkov. Manjkata le:

- `recipe.created_at` za datum nastanka verzije in
- API endpoints za seznam, ustvarjanje, urejanje in aktivacijo verzij.

Proizvodni nalogi že hranijo `recipe_id` ob nastanku, zato sprememba
aktivne recepture ne sme vplivati na obstoječe naloge ali šarže.

## 2. Trenutno stanje

### 2.1 Podatkovni model

- `Recipe` (`backend/app/models/production.py:22`) že ima:
  - `product_id`, `version`, `output_qty`, `active`;
  - `UniqueConstraint(product_id, version)` (`uq_recipe_product_version`);
  - `CheckConstraint(version > 0)` in `CheckConstraint(output_qty > 0)`;
  - delni enolični indeks `uq_recipe_active_product`, ki dovoli največ eno
    aktivno verzijo na izdelek.
- `RecipeItem` (`backend/app/models/production.py:39`) že ima:
  - `recipe_id`, `material_id`, `qty`;
  - `UniqueConstraint(recipe_id, material_id)`;
  - `CheckConstraint(qty > 0)`.
- `ProductionOrder.recipe_id` (`backend/app/models/production.py:67`) že
  obstaja in je tuja ključ na `recipe.id`. Migracija zanj ni potrebna.
- `Recipe` **nima** `created_at`. To je edina manjkajoča podatkovna
  informacija za acceptance criterion 1.
- Količine so v obstoječih tabelah `numeric(12,3)`, v Pythonu `Decimal`.
  To velja za `recipe.output_qty`, `recipe_item.qty`, `production_order`
  (prek recepture) in šarže.

### 2.2 Obstaječi API in pravila

- Trenutno ni javnih endpointov za branje ali pisanje receptur.
  `backend/app/api/orders.py` uporablja interno pomožno funkcijo
  `active_recipe()` samo za predogled in ustvarjanje nalogov.
- Vzorec za nove endpointe: `backend/app/api/batches.py`,
  `backend/app/schemas/batches.py`, `backend/tests/test_batches.py`.
- Vloge se preverjajo z `require_roles(...)`
  (`backend/app/api/dependencies.py:51`); neprijavljen uporabnik dobi
  `401`, napačna vloga `403`.
- CORS v `backend/app/main.py:30` dovoljuje samo `GET` in `POST`.
  Zato tudi urejanje uporablja `POST`, ne `PUT/PATCH/DELETE`.
- Za izbor surovin že obstaja `GET /api/traceability/materials`
  (`backend/app/api/traceability.py:67`). Preverjeno v kodi:
  - vrne **vse** vrstice iz `material`, ne le surovin s serijami;
  - vrača `MaterialOption` s polji `id`, `name`, `type`, `unit`;
  - dostopen je vlogama `planner` in `quality`.
  Zato ga uporabimo nespremenjenega; nov endpoint ni potreben.
- Za izbor izdelkov obstaja samo `GET /api/lookup/products`
  (`backend/app/api/orders.py:56`), ki je dostopen samo planerju in vrne
  le izdelke z aktivno recepturo. Za upravljanje verzij potrebujemo nov
  seznam vseh izdelkov za vlogo `quality`.
- Alembic je trenutno na reviziji `0005_quality_measurements`.
- Integracijski testi uporabljajo fixture `inventory_db` in se izvajajo
  samo z `--postgres` (`backend/tests/conftest.py:19`).

## 3. Odločitve

1. **Ločena transakcija za ustvarjanje in aktivacijo (potrjeno).**
   Acceptance criterion 6 zahteva, da je aktivacija ločen korak.
   Criterion 10 interpretiramo kot: vsaka operacija (ustvarjanje,
   shranjevanje, aktivacija) je ena atomska transakcija. Ustvarjanje in
   aktivacija nista v istem HTTP klicu. Uporabnik je to razlago potrdil.
2. **Količine ostanejo `Decimal` z največ tremi decimalkami (potrjeno).**
   Ne spreminjamo obstoječih tabel in pogodb nalogov/šarž. Uporabimo
   obstoječi `Quantity` iz `backend/app/schemas/inventory.py:12`
   (`Decimal`, `> 0`, `max_digits=12`, `decimal_places=3`). To pomeni
   natančne tisočinke brez plavajočih števil; frontend jih pretvarja s
   `quantities.ts`.
3. **Nova prazna verzija 1 dobi `output_qty = 1.000` (potrjeno).** Če
   izdelek še nima nobene recepture, ni vira za kopiranje. Uporabnik
   izhodno količino nato uredi pred aktivacijo.
4. **Če izdelek ima verzije, a nobena ni aktivna, ustvarjanje vrne
   `409` (potrjeno).** Takšno stanje ni dosegljivo prek API-ja
   (deaktivacija se zgodi le ob aktivaciji nove verzije) in ni vira za
   kopiranje. Izdelek brez verzij dobi prazno verzijo 1.
5. **Aktivirati je mogoče samo najnovejšo, še neuporabljeno in
   neprazno neaktivno verzijo (potrjeno).** S tem preprečimo ponovno
   aktivacijo starejših verzij, ki je izven obsega (criterion 7 in
   poglavje »Izven obsega«).
6. **Brisanje receptur ni del API-ja.** Nobenega `DELETE` endpointa ne
   dodamo; tuji ključi z `ondelete="RESTRICT"` ostanejo nespremenjeni.
7. **Obstoječi endpointi ostanejo nespremenjeni.** Ne spreminjamo
   `GET /api/lookup/products`, `GET /api/lookup/materials`,
   `GET /api/traceability/materials` ali pravic drugih vlog.

## 4. Podatkovni model in migracija

### 4.1 Model

V `backend/app/models/production.py` v `Recipe` dodamo:

- `created_at: Mapped[datetime]` z
  `mapped_column(DateTime(timezone=True), server_default=func.now())`.

Uvoz `datetime` in `DateTime`/`func` dopolnimo po vzoru `User.created_at`
(`backend/app/models/user.py:36`). Drugih sprememb modela ni.

### 4.2 Migracija (odobrena)

Nova datoteka `backend/alembic/versions/0006_recipe_created_at.py`:

- `revision = "0006_recipe_created_at"`
- `down_revision = "0005_quality_measurements"`
- `upgrade()`: `op.add_column("recipe", sa.Column("created_at",
  sa.DateTime(timezone=True), server_default=sa.func.now(),
  nullable=False))`
- `downgrade()`: `op.drop_column("recipe", "created_at")`

Obstoječe vrstice ob migraciji dobijo trenutni čas migracije, ker
zgodovinskega datuma nastanka ni mogoče rekonstruirati. To je treba
zapisati v dnevnik sprememb. Migracija ne spreminja obstoječih
omejitev `uq_recipe_product_version`, `uq_recipe_active_product`,
`ck_recipe_version`, `ck_recipe_output_qty` ali `ck_recipe_item_qty`.

Migracija je zaščitena datoteka; uporabnik je izvedbo odobril v okviru
potrditve tega načrta in `tasks.md`.

## 5. Poslovna pravila

### 5.1 Ustvarjanje nove verzije

- Izdelek mora obstajati, sicer `404`.
- Če izdelek nima nobene verzije:
  - ustvari se neaktivna verzija 1 z `output_qty = 1.000` in brez postavk.
- Če ima izdelek aktivno verzijo:
  - nova verzija dobi `version = max(version) + 1`;
  - `output_qty` in vse postavke (`material_id`, `qty`) se kopirajo iz
    aktivne verzije;
  - nova verzija je `active = false`.
- Če izdelek ima verzije, a nobena ni aktivna: `409`.
- Za sočasno ustvarjanje ne uveljavljamo dolgotrajnega zaklepa izdelka.
  Enoličnost rešuje baza; kršitev `uq_recipe_product_version` se po
  `IntegrityError` (SQLSTATE `23505`) preslika v `409` in transakcija se
  v celoti razveljavi. To neposredno ustreza acceptance criterion 5.
- Postavke aktivne verzije se berejo v isti transakciji. Vsebina
  obstoječih verzij je nespremenljiva, zato morebitna sočasna
  deaktivacija ne more pokvariti kopije.

### 5.2 Urejanje vsebine

Urejanje poteka kot ena operacija `save`, ki v celoti zamenja vsebino
neaktivne in še neuporabljene verzije:

- `output_qty` se nastavi na novo vrednost;
- vse obstoječe postavke se zamenjajo s poslanimi;
- `version`, `active` in `created_at` se ne spreminjajo.

Pogoji:

- receptura mora obstajati, sicer `404`;
- aktivne recepture ni mogoče urejati (`409`);
- recepture, ki je že uporabljena v vsaj enem `production_order`, ni
  mogoče urejati (`409`);
- vsaj ena postavka, sicer `422`;
- vse količine (`output_qty`, `qty`) morajo biti `> 0` in imeti največ
  3 decimalke, sicer `422`;
- vsaka surovina se sme v recepturi pojaviti največ enkrat, sicer `422`;
- vsaka `material_id` mora obstajati, sicer `404`.

Shranjevanje se izvede v eni transakciji: zaklep recepture
(`with_for_update`), preveritve, zamenjava postavk, `commit`. Ob napaki
se vse razveljavi, stare postavke in `output_qty` ostanejo nespremenjeni.

### 5.3 Aktivacija

- receptura mora obstajati, sicer `404`;
- že aktivna receptura: `409`;
- aktivirati je mogoče samo verzijo z najvišjo številko za izdelek,
  sicer `409` (preprečena ponovna aktivacija starejše verzije);
- uporabljene verzije ni mogoče ponovno aktivirati: `409`;
- prazne recepture ni mogoče aktivirati: `409`;
- ob uspehu se prejšnja aktivna verzija nastavi na `active = false`,
  ciljna pa na `active = true`; vsebina, `version` in `created_at` se ne
  spreminjajo.

Aktivacija zaklene vrstico izdelka in ciljne recepture, da se dve
sočasni aktivaciji ne moreta izvesti nekonsistentno. Delni enolični
indeks `uq_recipe_active_product` je zadnja zaščita; morebitni
`IntegrityError` se preslika v `409` in transakcija se razveljavi.

### 5.4 Uporabljenost v nalogih

`used_in_orders` se izračuna kot obstoj vsaj enega `ProductionOrder` z
`recipe_id` enakim obravnavani recepturi. To ni novo polje v bazi.
Za seznam verzij se uporabi en poizvedba po množici `recipe_id`, ne
N+1 poizvedb.

## 6. Implementacijske podrobnosti

### 6.1 Nove datoteke

- `backend/app/schemas/recipes.py` – Pydantic sheme.
- `backend/app/api/recipes.py` – router z novimi endpoints.
- `backend/tests/test_recipes.py` – API in integracijski testi.
- `backend/alembic/versions/0006_recipe_created_at.py` – migracija
  (šele po odobritvi).

### 6.2 Spremenjene datoteke

- `backend/app/models/production.py` – `Recipe.created_at`.
- `backend/app/main.py` – samo `app.include_router(recipes_router)`.
- `docs/03-podatkovni-model.md` – v tabelo `recipe` in ER diagram dodati
  `created_at`.

### 6.3 Pomožne funkcije v `api/recipes.py`

Predlagane interne funkcije (brez novega servisnega sloja, po vzoru
`orders.py`):

- `recipe_items()` – `selectinload(Recipe.items).joinedload(RecipeItem.material)`.
- `used_recipe_ids(db, recipe_ids)` – množica uporabljenih `recipe_id`.
- `recipe_detail(db, recipe)` – sestavi `RecipeVersionOut`.
- `next_version(db, product_id)` – vrne `max(version) + 1`; ločena
  funkcija omogoči testiranje `409` ob enoličnosti.
- `is_used(db, recipe_id)` – obstoj naloga za recepturo.

### 6.4 Sheme

```text
RecipeItemIn
  material_id: RecordId
  qty: Quantity

RecipeVersionSave
  output_qty: Quantity
  items: list[RecipeItemIn]   # neprazno, unikatne material_id

RecipeItemOut
  material_id: int
  material_name: str
  material_type: MaterialType
  unit: str
  qty: Decimal

RecipeVersionSummary
  id: int
  version: int
  output_qty: Decimal
  active: bool
  created_at: datetime
  used_in_orders: bool
  editable: bool
  activatable: bool

RecipeVersionOut(RecipeVersionSummary)
  product_id: int
  product_name: str
  product_unit: str
  items: list[RecipeItemOut]
```

Pravila v shemah:

- `extra="forbid"`;
- `output_qty` in `qty` uporabita obstoječi `Quantity`;
- `items` mora imeti vsaj en element; sporočilo v slovenščini;
- podvojena `material_id` v enem zahtevku se zavrne s `422` in slovenskim
  sporočilom.

### 6.5 Izračun zastavic

- `editable = not active and not used_in_orders`
- `activatable = not active and not used_in_orders and
  version == max_version_for_product and len(items) > 0`

Aktivna verzija ima `editable = false` in `activatable = false`.
Uporabljena neaktivna verzija ima `editable = false` in
`activatable = false`.

## 7. Testna strategija

Novi testi v `backend/tests/test_recipes.py` uporabijo `inventory_db` in
vzorec iz `backend/tests/test_orders.py` (fixture z uporabniki, izdelki,
surovinami, recepturami in `TestClient`).

### 7.1 Fixture

- uporabnik `quality` in uporabnik `planner`;
- izdelek z aktivno verzijo 1 in postavkami;
- izdelek brez recepture;
- izdelek z verzijami, a brez aktivne (za `409`);
- izdelek z uporabljeno verzijo prek `ProductionOrder`;
- materiali za dodajanje/odstranjevanje.

### 7.2 Pokritost acceptance criteria

1. Seznam verzij vrne `version`, `created_at`, `active`; neznan izdelek
   vrne `404`; seznam je urejen po padajoči verziji.
2. Ustvarjanje iz aktivne verzije kopira vse postavke in `output_qty`;
   nova verzija je neaktivna; izdelek brez verzij dobi prazno verzijo 1;
   izdelek z verzijami brez aktivne vrne `409`.
3. Urejanje neaktivne neuporabljene verzije doda/odstrani postavke in
   spremeni `output_qty`; aktivna in uporabljena verzija vrneta `409`;
   `version` in `created_at` ostaneta nespremenjena.
4. Prazna receptura, `qty <= 0`, `output_qty <= 0`, več kot 3 decimalke,
   napačni tipi in podvojene surovine vrnejo `422`; stanje v bazi se ne
   spremeni.
5. Nova verzija je `max + 1`; obstoječi par `(product_id, version)` se
   ne ponovi. Za `409` se v testu monkeypatcha `next_version()`, da vrne
   že zasedeno številko; preveri se, da se ne doda nobena vrstica.
6. Aktivacija deaktivira prejšnjo aktivno verzijo in aktivira novo;
   največ ena aktivna verzija ostane; ponovna aktivacija, starejša
   verzija, uporabljena verzija in prazna verzija vrnejo `409`.
7. Aktivne in uporabljene verzije ni mogoče urejati; brisanje ni
   izpostavljeno (preveri, da ni `DELETE` poti).
8. Nalog, ustvarjen pred novo verzijo, še vedno kaže na staro
   `recipe_id` in stare postavke tudi po ustvarjanju, urejanju in
   aktivaciji nove verzije.
9. Vse nove poti vrnejo `401` brez veljavne prijave in `403` za vse
   vloge razen `quality` (tudi `admin`).
10. Neuspešno ustvarjanje, shranjevanje ali aktivacija ne pustijo delnih
    sprememb; preveri se število receptur/postavk in aktivna verzija.

### 7.3 Vloga in varnost

Za vsako novo pot se parametrizirajo vse vloge iz `Role` in primeri
`missing`, `invalid`, `expired`, `inactive` po vzoru
`backend/tests/test_orders.py:108`.

### 7.4 Opomba o CI

Obstoječi CI zažene `pytest` brez `--postgres`, zato se integracijski
testi z `inventory_db` v CI preskočijo. To je obstoječa omejitev, ne
posledica te funkcije. Med izvedbo je treba teste z bazo zagnati v
backend kontejnerju z:

```text
docker compose exec backend pytest tests/test_recipes.py -q --postgres
docker compose exec backend pytest --postgres
```

Morebitna sprememba CI je zaščitena datoteka in zahteva ločeno
odobritev; ni del tega načrta.

## 8. Potrjene odločitve in preostala tveganja

Uporabnik je potrdil:

1. ustvarjanje in aktivacija sta ločena endpointa, vsak v svoji atomski
   transakciji (AC6/AC10);
2. količine ostanejo `Decimal`/`numeric(12,3)` z največ 3 decimalkami;
3. obstoječe recepture ob migraciji dobijo `created_at` = čas migracije;
4. nova prazna verzija 1 dobi `output_qty = 1.000`;
5. izdelek z verzijami brez aktivne vrne `409`;
6. za izbor surovin se uporabi obstoječi
   `GET /api/traceability/materials`, ker vrne vse surovine, polja
   `id`/`name`/`type`/`unit` in je dostopen vlogi `quality`.

Preostala tveganja:

1. **CI in PostgreSQL.** Integracijski testi se v CI trenutno
   preskočijo, ker CI ne nastavi `--postgres`. To je obstoječa omejitev;
   morebitna sprememba CI je zaščitena datoteka in zahteva ločeno
   odobritev.
2. **Sočasno ustvarjanje.** Po dogovoru se ne serializira z zaklepom
   izdelka; ena od sočasnih zahtev lahko dobi `409`. To je skladno z
   AC5 in se ne ponavlja samodejno.
3. **Zgodovinski datum nastanka.** Za recepture, ustvarjene pred to
   migracijo, pravega datuma ni mogoče rekonstruirati.

## 9. Pogodba API-ja za `002-recipe-versions-ui`

Vse nove poti zahtevajo prijavo in vlogo `quality`. Neveljavna prijava
vrne `401`, druga vloga `403`. Neobstoječi ID v poti vrne `422`.

| Metoda | Pot | Namen | Uspeh |
|---|---|---|---|
| GET | `/api/lookup/recipe-products` | seznam vseh izdelkov za izbor | `200 list[ProductOption]` |
| GET | `/api/products/{product_id}/recipe-versions` | seznam verzij izdelka | `200 list[RecipeVersionSummary]` |
| GET | `/api/recipe-versions/{recipe_id}` | podrobnosti verzije | `200 RecipeVersionOut` |
| POST | `/api/products/{product_id}/recipe-versions` | ustvari neaktivno verzijo (kopijo aktivne ali prazno v1) | `201 RecipeVersionOut` |
| POST | `/api/recipe-versions/{recipe_id}/save` | shrani `output_qty` in vse postavke | `200 RecipeVersionOut` |
| POST | `/api/recipe-versions/{recipe_id}/activate` | aktiviraj verzijo | `200 RecipeVersionOut` |

Za izbor surovin UI uporabi obstoječi, nespremenjeni
`GET /api/traceability/materials` (`200 list[MaterialOption]`).

### 9.1 `RecipeVersionSummary`

```json
{
  "id": 12,
  "version": 2,
  "output_qty": "1000.000",
  "active": false,
  "created_at": "2026-12-05T10:15:30+01:00",
  "used_in_orders": false,
  "editable": true,
  "activatable": true
}
```

- `active` je status aktivna/neaktivna.
- `created_at` je čas nastanka v bazi; UI ga prikaže v
  Europe/Ljubljana.
- `editable` pove, ali UI sme prikazati urejanje.
- `activatable` pove, ali UI sme prikazati gumb »Aktiviraj«.

### 9.2 `RecipeVersionOut`

```json
{
  "id": 12,
  "product_id": 3,
  "product_name": "Jabolčni sok 1 L",
  "product_unit": "kos",
  "version": 2,
  "output_qty": "1000.000",
  "active": false,
  "created_at": "2026-12-05T10:15:30+01:00",
  "used_in_orders": false,
  "editable": true,
  "activatable": true,
  "items": [
    {
      "material_id": 7,
      "material_name": "Jabolčni koncentrat",
      "material_type": "ingredient",
      "unit": "kg",
      "qty": "80.000"
    }
  ]
}
```

### 9.3 `RecipeVersionSave`

```json
{
  "output_qty": "1000.000",
  "items": [
    {"material_id": 7, "qty": "80.000"},
    {"material_id": 8, "qty": "25.000"}
  ]
}
```

### 9.4 Napake po poteh

| Pot | Koda | Sporočilo / pogoj |
|---|---|---|
| vse | 401 | neveljavna ali potekla prijava |
| vse | 403 | vloga ni `quality` |
| GET seznam | 404 | `Izdelek ni najden.` |
| GET podrobnosti | 404 | `Receptura ni najdena.` |
| POST ustvari | 404 | `Izdelek ni najden.` |
| POST ustvari | 409 | `Za ta izdelek ni aktivne recepture.` (verzije obstajajo, nobena aktivna) |
| POST ustvari | 409 | `Receptura se je medtem spremenila. Poskusi znova.` (enoličnost) |
| POST shrani | 404 | `Receptura ni najdena.` |
| POST shrani | 404 | `Surovina ni najdena.` |
| POST shrani | 409 | `Aktivne recepture ni mogoče urejati. Ustvari novo verzijo.` |
| POST shrani | 409 | `Uporabljene recepture ni mogoče urejati.` |
| POST shrani | 422 | prazna receptura, neveljavne količine, podvojena surovina |
| POST aktiviraj | 404 | `Receptura ni najdena.` |
| POST aktiviraj | 409 | `Receptura je že aktivna.` |
| POST aktiviraj | 409 | `Aktivirati je mogoče samo najnovejšo neuporabljeno verzijo recepture.` |
| POST aktiviraj | 409 | `Receptura mora vsebovati vsaj eno postavko.` |
| POST aktiviraj | 409 | `Aktivacije ni bilo mogoče izvesti. Poskusi znova.` (enoličnost aktivne) |

### 9.5 Zaporedje klicev v UI (002)

1. `GET /api/lookup/recipe-products` – izbor izdelka.
2. `GET /api/products/{product_id}/recipe-versions` – seznam verzij.
3. `GET /api/recipe-versions/{recipe_id}` – podrobnosti izbrane verzije.
4. `GET /api/traceability/materials` – izbor surovin za urejanje.
5. `POST /api/products/{product_id}/recipe-versions` – »Nova verzija«.
6. `POST /api/recipe-versions/{recipe_id}/save` – shranjevanje urejanja.
7. `POST /api/recipe-versions/{recipe_id}/activate` – »Aktiviraj«.

## 10. Izven obsega

- Uporabniški vmesnik (glej 002).
- Brisanje receptur.
- Primerjava verzij in zgodovina sprememb.
- Ponovna aktivacija starejše verzije.
- Spremembe obstoječih endpointov za druge vloge.
- Spremembe `production_order` modela ali migracij za `recipe_id`.
