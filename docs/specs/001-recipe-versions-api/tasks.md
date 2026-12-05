<!-- — naloge za izvedbo US-16a po potrjenem načrtu. -->
# US-16a – Naloge

- **Načrt:** `docs/specs/001-recipe-versions-api/plan.md`
- **Specifikacija:** `docs/specs/001-recipe-versions-api/spec.md`
- **Vloga:** samo `quality`
- **Pravilo:** načrt, migracija in API pogodba so potrjeni; izvedba poteka po vrstnem redu nalog.

## Pregled

| # | Naloga | Pogoj | Skill |
|---|---|---|---|
| 0 | Odobritev načrta, migracije in pogodbe API | potrjeno | – |
| 1 | `Recipe.created_at` in migracija `0006` | AC1 | – |
| 2 | Sheme `schemas/recipes.py` | AC1–AC4 | `add-api-endpoint` |
| 3 | Izbor izdelkov, seznam in podrobnosti verzij | AC1, AC9 | `add-api-endpoint` |
| 4 | Ustvarjanje nove verzije | AC2, AC5 | `add-api-endpoint` |
| 5 | Shranjevanje vsebine neaktivne verzije | AC3, AC4, AC7 | `add-api-endpoint` |
| 6 | Aktivacija verzije in registracija routerja | AC6, AC7, AC10 | `add-api-endpoint` |
| 7 | Testi branja in ustvarjanja | AC1, AC2, AC5 | `write-tests` |
| 8 | Testi shranjevanja in validacije | AC3, AC4, AC7 | `write-tests` |
| 9 | Testi aktivacije, vlog in transakcij | AC6, AC9, AC10 | `write-tests` |
| 10 | Regresijski test nalogov in šarž | AC8 | `write-tests` |
| 11 | Dokumentacija podatkovnega modela | AC1 | – |
| 12 | Končno preverjanje | vsi | – |

---

## Naloga 0 – Odobritev načrta, migracije in pogodbe API

**Cilj:** potrditi odločitve iz `plan.md`, preden se dotaknemo kode.

**Stanje:** opravljeno. Uporabnik je potrdil:

1. ustvarjanje in aktivacija sta ločena endpointa, vsak v svoji atomski
   transakciji (AC6/AC10);
2. količine ostanejo `Decimal` z največ 3 decimalkami (`numeric(12,3)`);
3. obstoječe recepture ob migraciji dobijo `created_at` = čas migracije;
4. nova prazna verzija 1 ima privzeto `output_qty = 1.000`;
5. izdelek z verzijami brez aktivne vrne `409`;
6. za izbor surovin se uporabi obstoječi
   `GET /api/traceability/materials`; preverjeno je, da vrne vse
   surovine, polja za enoto in tip ter da je dostopen vlogi `quality`.
   Nov endpoint `GET /api/lookup/recipe-materials` ni potreben.

**Done when:** odobritev prejeta in zabeležena v `plan.md`.

---

## Naloga 1 – `Recipe.created_at` in migracija `0006`

**Pogoj:** AC1 (datum nastanka), AC10 (nespremenjeno obstoječe stanje).
**Skill:** brez skilla; migracija je zaščitena datoteka, izvedba je
odobrena.

**Datoteke:**

- `backend/app/models/production.py`
- `backend/alembic/versions/0006_recipe_created_at.py` (nova)
- `docs/03-podatkovni-model.md` (šele v nalogi 11)

**Koraki:**

1. V `Recipe` dodaj `created_at`:
   - `DateTime(timezone=True)`;
   - `server_default=func.now()`;
   - tip `Mapped[datetime]`.
2. Uvozi `datetime`, `DateTime` in `func` po vzoru
   `backend/app/models/user.py`.
3. Ustvari migracijo `0006_recipe_created_at` z
   `down_revision = "0005_quality_measurements"`.
4. V `upgrade()` dodaj neprazno kolono `created_at` s privzeto vrednostjo
   `now()`; v `downgrade()` jo odstrani.
5. Ne spreminjaj obstoječih omejitev in indeksov.
6. Zaženi `docker compose exec backend alembic upgrade head`.

**Done when:** model in migracija se ujemata; migracija se uspešno
izvede in razveljavi na lokalni bazi; obstoječe recepture imajo
`created_at`.

---

## Naloga 2 – Sheme `schemas/recipes.py`

**Pogoj:** AC1–AC4.
**Skill:** `add-api-endpoint`.

**Datoteke:**

- `backend/app/schemas/recipes.py` (nova)

**Koraki:**

1. Uporabi `RecordId` in `Quantity` iz `backend/app/schemas/inventory.py`.
2. Dodaj `RecipeItemIn` (`material_id`, `qty`).
3. Dodaj `RecipeVersionSave` (`output_qty`, `items`).
4. V validatorju za `items`:
   - zavrni prazen seznam s slovenskim sporočilom;
   - zavrni podvojeno `material_id` s slovenskim sporočilom.
5. Dodaj `RecipeItemOut`.
6. Dodaj `RecipeVersionSummary` in `RecipeVersionOut` po pogodbi iz
   `plan.md`, poglavje 9.
7. Uporabi `ConfigDict(extra="forbid")` pri vhodnih shemah.
8. Ne dodajaj polj, ki jih pogodba ne predvideva.

**Done when:** sheme se uvozijo brez napak; OpenAPI prikaže pravilne
tipe; neveljavne količine in prazna/podvojena vsebina se zavrnejo.

---

## Naloga 3 – Izbor izdelkov, seznam in podrobnosti verzij

**Pogoj:** AC1, AC9.
**Skill:** `add-api-endpoint`.

**Datoteke:**

- `backend/app/api/recipes.py` (nova)
- `backend/app/main.py` (registracija routerja)

**Koraki:**

1. Ustvari router z `prefix="/api"` in tagom `Recepture`.
2. Dodaj `GET /api/lookup/recipe-products`:
   - samo `Role.quality`;
   - vrne vse izdelke (`ProductOption`), urejene po imenu in ID;
   - ne spreminjaj obstoječega `GET /api/lookup/products`.
3. Dodaj `GET /api/products/{product_id}/recipe-versions`:
   - preveri obstoj izdelka, sicer `404`;
   - vrne vse verzije, urejene po padajoči `version`;
   - izračunaj `used_in_orders`, `editable`, `activatable`;
   - `created_at` je obvezen v odgovoru.
4. Dodaj `GET /api/recipe-versions/{recipe_id}`:
   - preveri obstoj recepture, sicer `404`;
   - vrne podrobnosti z izdelkom in postavkami;
   - postavke uredi po `id`.
5. Uporabi `selectinload`/`joinedload` po vzoru `orders.py`; ne uvajaj
   N+1 poizvedb.
6. Registriraj router v `main.py` z `app.include_router(...)`.
7. Ne dodajaj novega endpointa za surovine; uporabi obstoječi
   `GET /api/traceability/materials` (preverjeno: vse surovine, polja
   `id`/`name`/`type`/`unit`, dostop za `quality`).

**Done when:** vse tri poti vrnejo pravilne podatke; neznan izdelek ali
receptura vrne `404`; vse vloge razen `quality` dobijo `403`;
neprijavljen uporabnik `401`.

---

## Naloga 4 – Ustvarjanje nove verzije

**Pogoj:** AC2, AC5.
**Skill:** `add-api-endpoint`.

**Datoteke:**

- `backend/app/api/recipes.py`

**Koraki:**

1. Dodaj `POST /api/products/{product_id}/recipe-versions`.
2. Preveri izdelek, sicer `404`.
3. Poišči aktivno verzijo z vsemi postavkami.
4. Če aktivne ni:
   - če izdelek nima nobene verzije, ustvari neaktivno verzijo 1 z
     `output_qty = 1.000` in brez postavk;
   - če verzije obstajajo, vrni `409` z dogovorjenim sporočilom.
5. Če aktivna obstaja:
   - izračunaj `version = max(version) + 1`;
   - kopiraj `output_qty` in vse postavke;
   - nova verzija je `active = false`.
6. Dodaj recepturo in postavke v eni transakciji.
7. Po `IntegrityError` s SQLSTATE `23505` za
   `uq_recipe_product_version` razveljavi transakcijo in vrni `409`.
8. Odgovor naj bo `RecipeVersionOut` s statusom `201`.
9. Ne dodajaj zaklepa izdelka za ustvarjanje; enoličnost rešuje baza
   (AC5).

**Done when:** kopija vsebuje vse postavke in je neaktivna; nova verzija
ima zaporedno številko; prazna v1 nastane le pri izdelku brez verzij;
sočasna/enoličnostna kršitev vrne `409` brez delne vrstice.

---

## Naloga 5 – Shranjevanje vsebine neaktivne verzije

**Pogoj:** AC3, AC4, AC7.
**Skill:** `add-api-endpoint`.

**Datoteke:**

- `backend/app/api/recipes.py`

**Koraki:**

1. Dodaj `POST /api/recipe-versions/{recipe_id}/save`.
2. Zakleni recepturo (`with_for_update`), sicer `404`.
3. Zavrni aktivno recepturo s `409`.
4. Zavrni recepturo, ki je uporabljena v `production_order`, s `409`.
5. Preveri, da vse `material_id` obstajajo, sicer `404`.
6. Nastavi `output_qty` in zamenjaj vse postavke z novimi.
7. Ne spreminjaj `version`, `active` ali `created_at`.
8. Izvedi vse v eni transakciji; ob napaki razveljavi in ohrani staro
   stanje.
9. Vrni `RecipeVersionOut` s statusom `200`.
10. Morebitni `IntegrityError` zaradi podvojene surovine razveljavi;
    primarno naj bo taka vsebina že zavrnjena s `422`.

**Done when:** neaktivna neuporabljena verzija se lahko v celoti uredi;
aktivna in uporabljena vrneta `409`; neveljavna vsebina vrne `422`;
neuspeh ne spremeni obstoječih postavk.

---

## Naloga 6 – Aktivacija verzije in registracija routerja

**Pogoj:** AC6, AC7, AC10.
**Skill:** `add-api-endpoint`.

**Datoteke:**

- `backend/app/api/recipes.py`

**Koraki:**

1. Dodaj `POST /api/recipe-versions/{recipe_id}/activate`.
2. Zakleni izdelek in ciljno recepturo, sicer `404`.
3. Zavrni že aktivno recepturo s `409`.
4. Zavrni verzijo, ki ni najnovejša za izdelek, s `409`.
5. Zavrni uporabljeno verzijo s `409`.
6. Zavrni prazno recepturo s `409`.
7. Deaktiviraj prejšnjo aktivno verzijo in aktiviraj ciljno v eni
   transakciji.
8. Ne spreminjaj vsebine, `version` ali `created_at`.
9. `IntegrityError` zaradi `uq_recipe_active_product` razveljavi in vrni
   `409` z dogovorjenim sporočilom.
10. Vrni `RecipeVersionOut` s statusom `200`.

**Done when:** po aktivaciji je natanko ena aktivna verzija; prejšnja je
neaktivna, a njena vsebina nespremenjena; starejše, uporabljene, prazne
in že aktivne verzije vrnejo `409`.

---

## Naloga 7 – Testi branja in ustvarjanja

**Pogoj:** AC1, AC2, AC5, AC9.
**Skill:** `write-tests`.

**Datoteke:**

- `backend/tests/test_recipes.py` (nova)

**Koraki:**

1. Ustvari fixture po vzoru `backend/tests/test_orders.py`:
   - `quality` in `planner` uporabnika;
   - izdelek z aktivno v1 in postavkami;
   - izdelek brez recepture;
   - izdelek z verzijami brez aktivne;
   - materiale.
2. Testiraj `GET /api/lookup/recipe-products`:
   - vrne tudi izdelke brez recepture;
   - neznana prijava/vloga.
3. Testiraj seznam verzij:
   - `version`, `created_at`, `active`, `used_in_orders`, `editable`,
     `activatable`;
   - urejenost po padajoči verziji;
   - neznan izdelek `404`.
4. Testiraj podrobnosti:
   - postavke in izdelek;
   - neznana receptura `404`.
5. Testiraj ustvarjanje:
   - kopija aktivne vsebine in `output_qty`;
   - nova verzija je neaktivna;
   - prazna v1 pri izdelku brez verzij;
   - izdelek z verzijami brez aktivne `409`;
   - `next_version()` monkeypatch na zasedeno številko → `409` in brez
     nove vrstice.
6. Preveri, da se ob napaki ne doda nobena receptura/postavka.

**Done when:** testi pokrijejo AC1, AC2 in AC5 ter se uspešno izvedejo z
`--postgres`.

---

## Naloga 8 – Testi shranjevanja in validacije

**Pogoj:** AC3, AC4, AC7.
**Skill:** `write-tests`.

**Datoteke:**

- `backend/tests/test_recipes.py`

**Koraki:**

1. Testiraj uspešno urejanje neaktivne neuporabljene verzije:
   - dodajanje postavke;
   - odstranitev postavke;
   - sprememba `qty` in `output_qty`;
   - `version` in `created_at` ostaneta nespremenjena.
2. Testiraj zavrnitve:
   - aktivna verzija `409`;
   - uporabljena verzija `409`;
   - neznana receptura `404`;
   - neznana surovina `404`.
3. Testiraj `422`:
   - prazen seznam postavk;
   - `qty = 0`, negativna, več kot 3 decimalke, napačen tip;
   - `output_qty <= 0`;
   - podvojena `material_id`.
4. Po vsaki zavrnitvi preveri, da so stare postavke in `output_qty` v
   bazi nespremenjeni.
5. Preveri, da ni `DELETE` poti za recepture.

**Done when:** vsi primeri vrnejo pričakovane kode in stanje baze.

---

## Naloga 9 – Testi aktivacije, vlog in transakcij

**Pogoj:** AC6, AC9, AC10.
**Skill:** `write-tests`.

**Datoteke:**

- `backend/tests/test_recipes.py`

**Koraki:**

1. Testiraj uspešno aktivacijo:
   - prejšnja aktivna postane neaktivna;
   - nova je aktivna;
   - vsebina prejšnje se ne spremeni;
   - natanko ena aktivna na izdelek.
2. Testiraj `409`:
   - že aktivna;
   - starejša verzija;
   - uporabljena verzija;
   - prazna verzija;
   - simulirana enoličnost aktivne verzije.
3. Parametriziraj vse nove poti po vlogah iz `Role`; pričakuj `200/201`
   samo za `quality`, sicer `403` (tudi `admin`).
4. Testiraj `401` za manjkajočo, neveljavno, poteklo in neaktivno
   prijavo po vzoru `backend/tests/test_orders.py`.
5. Preveri, da neuspešna aktivacija ne spremeni aktivne verzije.

**Done when:** AC6, AC9 in AC10 so pokriti; noben neuspeh ne pusti
delne spremembe.

---

## Naloga 10 – Regresijski test nalogov in šarž

**Pogoj:** AC8.
**Skill:** `write-tests`.

**Datoteke:**

- `backend/tests/test_recipes.py`

**Koraki:**

1. Kot `planner` ustvari proizvodni nalog na aktivni v1 prek
   `POST /api/orders`.
2. Kot `quality` ustvari v2, uredi vsebino in jo aktiviraj.
3. Preveri:
   - nalog še vedno kaže na v1;
   - `GET /api/orders` vrne stare postavke in staro verzijo;
   - nova aktivna verzija ne vpliva na obstoječi nalog.
4. Po potrebi preveri, da šarža, ustvarjena iz naloga, uporabi v1
   (obstoječe vedenje, brez sprememb).

**Done when:** AC8 je dokazan prek API-ja, ne le na ravni modela.

---

## Naloga 11 – Dokumentacija podatkovnega modela

**Pogoj:** AC1.
**Skill:** brez skilla.

**Datoteke:**

- `docs/03-podatkovni-model.md`

**Koraki:**

1. V tabelo `recipe` dodaj vrstico `created_at` (datum in čas s časovnim
   pasom; privzeto trenutni čas).
2. V ER diagram `RECIPE` dodaj `datetime created_at`.
3. Ne spreminjaj drugih tabel ali obstoječih omejitev.

**Done when:** dokumentacija se ujema z modelom in migracijo.

---

## Naloga 12 – Končno preverjanje

**Pogoj:** vsi AC.
**Skill:** brez skilla.

**Koraki:**

1. Zaženi migracijo:
   `docker compose exec backend alembic upgrade head`.
2. Zaženi ciljne teste:
   `docker compose exec backend pytest tests/test_recipes.py -q --postgres`.
3. Zaženi celotne backend teste:
   `docker compose exec backend pytest --postgres`.
4. Zaženi backend lint: `docker compose exec backend ruff check .`.
5. Preveri, da se obstoječi testi nalogov in šarž niso poslabšali.
6. Frontend se ne spreminja, zato frontend build ni potreben; če se med
   izvedbo izkaže drugače, ga zaženi.
7. Poročaj o vseh ukazih, ki jih ni bilo mogoče izvesti, in zakaj.

**Done when:** lint in testi so dejansko izvedeni; migracija je
uporabljena; vsi AC so pokriti; rezultati so poročani brez
pretiravanja.
