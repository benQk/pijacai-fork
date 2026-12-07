<!-- — opis, tehnologije, zagon in demonstracijski podatki. -->
# Pijacai

Pijacai je spletni sistem za vodenje proizvodnih šarž v manjši polnilnici pijač. Omogoča načrtovanje proizvodnih nalogov, evidentiranje surovin in njihove porabe, kontrolo kakovosti ter sledljivost med serijami surovin in končnimi šaržami.

## Tehnologije

- **Frontend:** React, TypeScript in Vite
- **Backend:** Python in FastAPI
- **Podatkovna baza:** PostgreSQL
- **Dostop do podatkov in migracije:** SQLAlchemy in Alembic
- **Zagon okolja:** Docker Compose


## Lokalni zagon

Potrebuješ zagnan Docker Desktop z Linux kontejnerji in Docker Compose. Ukaze izvajaj v korenski mapi projekta.

Ob prvi postavitvi ustvari lokalno konfiguracijo:

```powershell
Copy-Item .env.example .env
```

Nastavitve prilagodi v `.env`, ki ostane lokalna. Nato zaženi aplikacijo:

```powershell
docker compose up --build
```

- Aplikacija: [http://localhost:5174](http://localhost:5174)
- API dokumentacija: [http://localhost:8001/docs](http://localhost:8001/docs)
- PostgreSQL: `localhost:5433`

Backend pred zagonom samodejno izvede migracije baze. Za prvo prijavo v drugem terminalu ustvari začetnega administratorja:

```powershell
docker compose exec backend python -m app.seed
```

Sledi pozivom za ime, e-pošto in geslo, nato se prijavi v aplikaciji. Obstoječega računa ni treba ustvariti znova.

Za ustavitev uporabi:

```powershell
docker compose down
```

Podatki baze se ohranijo v Dockerjevem volumnu.

## Demonstracijski podatki

V zagnanem okolju pripravi šifrante, izdelek z recepturo, proizvodne linije in parametre kakovosti:

```powershell
docker compose exec backend python -m app.seed_inventory
docker compose exec backend python -m app.seed_production
docker compose exec backend python -m app.seed_lines
docker compose exec backend python -m app.seed_quality
```

Skripte dodajo manjkajoče demonstracijske podatke. Obstoječe aktivne recepture in mej kakovosti ne spreminjajo.

Kot administrator na strani **Uporabniki** ustvari račune za skladiščnika (`warehouse`), planerja (`planner`), operaterja (`operator`) in kontrolorja (`quality`). Prijavi se kot skladiščnik in prek **Prejem surovin** evidentiraj začetno zalogo; skripte zaloge ne ustvarijo.

Osnovni potek: prejem surovin → proizvodni nalog → zagon šarže → zaključek polnjenja → meritve kakovosti → sprostitev ali zavrnitev → sledljivost.

## Dokumentacija

- [Zasnova rešitve](docs/01-zasnova-resitve.md)
- [Funkcionalnosti in obseg](docs/02-funkcionalnosti-in-obseg.md)
- [Podatkovni model](docs/03-podatkovni-model.md)
- [Arhitektura in tehnološki sklad](docs/04-arhitektura-in-tehnoloski-sklad.md)
- [Uporabniške zgodbe](docs/05-uporabniske-zgodbe.md)
- [Wireframes](docs/06-wireframes.md)
- [Arhitekturne odločitve (ADR)](docs/adr/)

## CI/CD

![CI/CD](https://github.com/benQk/pijacai-fork/actions/workflows/ci-cd.yml/badge.svg)

**Nameščena aplikacija:** [https://pijacai.vercel.app](https://pijacai.vercel.app)
(frontend na Vercelu, backend in PostgreSQL na Renderju; API dokumentacija:
[https://pijacai-fork.onrender.com/docs](https://pijacai-fork.onrender.com/docs))

> Opomba: brezplačni Render strežnik po obdobju nedejavnosti zaspi, zato lahko
> prvi zahtevek traja približno minuto.

### Faze cevovoda

Workflow `.github/workflows/ci-cd.yml` se sproži ob vsakem pull requestu v vejo
`main` in ob vsakem pushu na `main`.

1. **lint** – preveri slog in kakovost kode: ESLint za frontend in Ruff za backend.
   Če linter najde napako, job pade.
2. **build** – zgradi frontend (`npm run build`) in pripravi paket backenda.
   Odvisnosti (npm, pip) se predpomnijo. Rezultata (`frontend/dist` in backend
   paket) se shranita kot artefakta.
3. **test** – zažene teste frontenda (Vitest) in backenda (pytest z
   integracijskimi testi na PostgreSQL servisu). Poročila o pokritosti kode se
   shranijo kot artefakt. Če katerikoli test pade, pade tudi cevovod.
4. **deploy** – teče samo ob pushu na `main` in samo, če so uspešno zaključeni
   jobi `lint`, `build` in `test`. Uporablja okolje `production` in artefakte
   iz joba `build` (aplikacije ne gradi ponovno). Frontend se namesti na
   Vercel, backend pa na Render prek deploy hooka. Skrivnosti so shranjene kot
   GitHub Secrets okolja `production`.

Veja `main` je zaščitena: spremembe se združujejo samo prek pull requestov,
obvezne preverbe pa so `lint`, `build` in `test`. Pull requesta s padajočim
cevovodom zato ni mogoče združiti.


## Agentno programiranje

### Orodje in model
- Orodje: [OpenCode](https://opencode.ai), verzija 1.19.6 (preveri z `opencode --version`).
- Model: brezplačni model Big Pickle prek OpenCode.
- Ključ modela se shrani z ukazom `/connect` v lokalno datoteko v uporabniški
  mapi (izven repozitorija). V repozitoriju ni nobenih skrivnosti.

### Kako zaženem agenta na projektu
1. Namestitev: `npm install -g opencode-ai` (potrebuješ Node.js).
2. V korenu repozitorija zaženi `opencode`.
3. V terminalu OpenCode vnesi `/connect`, izberi ponudnika in vnesi ključ,
   nato z `/models` izberi model.
4. Ne zaženi `/init` (prepisal bi `AGENTS.md`).
5. Za testiranje strani z Playwright MCP mora teči aplikacija
   (`docker compose up --build`) in biti nameščen Chromium
   (`npx playwright install chromium`).

### Pregled datotek za agenta
| Datoteka | Namen |
|---|---|
| `AGENTS.md` | Navodila agentu: ukazi, struktura, konvencije, pravila, zaščitene datoteke |
| `opencode.jsonc` | Nastavitve OpenCode: dovoljenja (varnost), formatter, MCP |
| `.agents/skills/add-api-endpoint/SKILL.md` | Postopek za dodajanje API končne točke |
| `.agents/skills/write-tests/SKILL.md` | Postopek za pisanje testov po konvencijah projekta |
| `docs/specs/001-recipe-versions-api/` | Specifikacija (`spec.md`), načrt (`plan.md`) in naloge (`tasks.md`) |
| `docs/specs/002-recipe-versions-ui/` | Specifikacija za uporabniški vmesnik |
| `.github/pull_request_template.md` | Predloga za opis PR |

### Varnost
Dovoljenja so v `opencode.jsonc` in so povzeta v `AGENTS.md`: branje `.env` in
zasebnih ključev je prepovedano, nevarni ukazi (npr. `rm -rf`, `git push --force`)
so blokirani, spremembe migracij, CI in konfiguracije zahtevajo potrditev.
Formatter se po urejanju datotek zažene samodejno.

### MCP
Konfiguriran je Playwright MCP (lokalno, brez žetonov), ki agentu omogoča
testiranje strani v brskalniku. Povezavo preveriš z `opencode mcp list`.
Podatkov za prijavo v aplikacijo agent ne hrani; vnese jih uporabnik.

### Delo po specifikaciji
`spec.md` (človek) → `plan.md` (agent, pregled človeka) → `tasks.md` (agent) →
implementacija s testi → PR (zelen CI, ročni pregled).

# Pijacai MCP strežnik

MCP strežnik prek stdio transporta, ki agentom omogoča branje podatkov o
recepturah in ustvarjanje nove neaktivne verzije recepture prek obstoječega
API-ja aplikacije Pijacai.

Strežnik ne podvaja poslovne logike in ne uvaja novih končnih točk. Uporablja
samo obstoječe endpointe backenda, prijavi se kot uporabnik z vlogo `quality`
in hrani žeton samo v pomnilniku.

- `stdout` je rezerviran izključno za MCP stdio protokol.
- Diagnostična sporočila se pišejo na `stderr`.
- Gesla in žetoni se nikoli ne izpišejo ali zapišejo.

## Predpogoji

- Node.js >= 18.
- Delujoč backend Pijacai (privzeto `http://localhost:8001`).
- Obstaja uporabnik z vlogo `quality` in znane poverilnice.
- Okoljske spremenljivke so nastavljene v procesu, ki zažene strežnik.

## Namestitev in zagon

Iz mape `mcp-server/`:

```sh
npm ci
npm run check
npm run build
npm start
```

Enakovreden ročni zagon:

```sh
node dist/index.js
```

Strežnik po zagonu čaka na MCP protokol na `stdin`. Ne pošiljaj vanj
diagnostičnih izpisov in ne uporabljaj `stdout` za lastne izpise.

## Okoljske spremenljivke

Strežnik bere samo `process.env`; datoteke `.env` ne nalaga samodejno.
Vrednosti nastavi v lupini, v okolju procesa ali prek MCP konfiguracije
(primer spodaj).

| Spremenljivka | Obvezna | Opis |
|---|---|---|
| `PIJACAI_API_URL` | ne | Osnovni URL backenda. Privzeto `http://localhost:8001`. |
| `PIJACAI_AGENT_EMAIL` | da | E-pošta uporabnika z vlogo `quality`. |
| `PIJACAI_AGENT_PASSWORD` | da | Geslo tega uporabnika. |

`PIJACAI_API_URL` mora uporabljati eno od:

- `http://localhost...`
- `http://127.0.0.1...`
- `https://...`

Druga kombinacija (npr. `http://192.168.0.10:8001`) ob zagonu sproži jasno
napako na `stderr` in ne-ničelno izhodno kodo. Za oddaljene naslove uporabi
`https://`.

Če `PIJACAI_AGENT_EMAIL` ali `PIJACAI_AGENT_PASSWORD` manjka oziroma je
prazen, se strežnik ne zažene in na `stderr` izpiše ime manjkajoče
spremenljivke (brez vrednosti).

Gesla ne zapisuj v repozitorij, v `opencode.jsonc`/`opencode.json` ali v
skripte. Uporabi reference na okoljske spremenljivke.

## Orodja

Vsa orodja imajo strogo zod shemo vhoda (`additionalProperties` ni dovoljen).

| Orodje | Vrsta | API | Vhod | Namen |
|---|---|---|---|---|
| `list_recipe_products` | branje | `GET /api/lookup/recipe-products` | brez | Izpiše izdelke za izbor in vrne `product_id`. |
| `list_recipe_versions` | branje | `GET /api/products/{product_id}/recipe-versions` | `{ product_id }` | Izpiše verzije recepture izbranega izdelka. |
| `create_recipe_version` | pisanje | `POST /api/products/{product_id}/recipe-versions` | `{ product_id }` | Ustvari novo neaktivno verzijo (kopijo aktivne ali prazno v1). Verzije ne aktivira. |

`create_recipe_version` je edino pisalno orodje. Ustvari zapis v bazi, zato
naj uporabnik klic pred izvedbo potrdi. Aktivacija recepture ni del tega
strežnika.

## Viri

| URI | Vsebina |
|---|---|
| `pijacai://docs/data-model` | `docs/03-podatkovni-model.md` (MIME `text/markdown`). |
| `pijacai://docs/recipe-api` | Dejanska pogodba API-ja za recepture: razdelek 9 iz `docs/specs/001-recipe-versions-api/plan.md`, prebran ob branju vira (ne ročni povzetek). |

Vira se bereta relativno na lokacijo strežnika, zato delujeta tako iz `src`
kot iz `dist`. Za branje mora biti mapa `docs/` prisotna v repozitoriju.

## Primer scenarija

1. Agent pokliče `list_recipe_products` in izbere izdelek (`product_id`).
2. Pokliče `list_recipe_versions` za pregled obstoječih verzij in stanja.
3. Po potrditvi uporabnika pokliče `create_recipe_version` za nov osnutek.
4. Znova pokliče `list_recipe_versions`, da preveri, da je nova verzija
   neaktivna in pripravljena za nadaljnje urejanje v aplikaciji.

## Primer konfiguracije v opencode

Primer se ujema s strukturo `mcp` v obstoječem `opencode.json` tega
repozitorija. Geslo in e-pošta se bereta iz okolja prek `{env:...}` in nista
zapisana v datoteki. Tega primera ni treba dodajati samodejno; datoteke
`opencode.json`/`opencode.jsonc` ne spreminjaj brez dogovora.

```jsonc
{
  "mcp": {
    "pijacai": {
      "type": "local",
      "command": ["node", "mcp-server/dist/index.js"],
      "environment": {
        "PIJACAI_API_URL": "http://localhost:8001",
        "PIJACAI_AGENT_EMAIL": "{env:PIJACAI_AGENT_EMAIL}",
        "PIJACAI_AGENT_PASSWORD": "{env:PIJACAI_AGENT_PASSWORD}"
      },
      "enabled": true
    }
  }
}
```

Pred zagonom poskrbi, da sta `PIJACAI_AGENT_EMAIL` in
`PIJACAI_AGENT_PASSWORD` nastavljena v okolju, iz katerega se zažene
opencode.

## Varnost in omejitve

- Žeton se hrani samo v pomnilniku procesa; ne zapisuje se na disk.
- Ob `401` pri klicu orodja se strežnik enkrat ponovno prijavi in ponovi
  zahtevo. Če tudi to ne uspe, vrne razumljivo napako.
- Napake API-ja se preslikajo v slovenska sporočila; surovi HTML, sledi sklada
  in telesa odgovorov se ne vračajo.
- Vsak klic ima časovno omejitev (10 s).
- Strežnik ne aktivira receptur, ne ureja postavk in ne briše podatkov.

## Preverjanje

```sh
npm run check   # tsc --noEmit
npm run build   # zgradi dist/
```

Hitri zagon brez okoljskih spremenljivk mora končati z jasno napako na
`stderr` in ne-ničelno izhodno kodo. Celoten scenarij z orodji zahteva
delujoč backend in veljavne poverilnice, zato se izvaja ročno.
