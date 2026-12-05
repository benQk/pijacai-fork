# US-16b – Nova verzija receptur (uporabniški vmesnik)

- **Povezana funkcionalnost:** F8 – Upravljanje receptur in šifrantov
- **Uporabniška vloga:** kontrolor kakovosti (`quality`)
- **MVP:** ne
- **Odvisnost:** `001-recipe-versions-api` mora biti dokončan in združen.

## Zgodba

Kot kontrolor kakovosti želim na strani aplikacije pregledovati verzije
receptur, ustvariti novo verzijo, jo urediti in aktivirati, da lahko
spreminjam sestavo izdelka brez posega v obstoječe naloge in šarže.

## Acceptance criteria

1. V navigaciji (`frontend/src/navigation.tsx`) je nova stran »Verzije
   receptur« z dovoljeno vlogo samo `quality`. Druge vloge je ne vidijo v
   meniju, neposredno odpiranje poti jim je onemogočeno (`canAccess`).

2. Uporabnik izbere izdelek in vidi seznam njegovih verzij: številka, datum
   nastanka, status (aktivna/neaktivna).

3. Gumb »Nova verzija« ustvari neaktivno kopijo aktivne verzije (ali novo
   recepturo, če aktivna ne obstaja) in odpre urejanje.

4. V urejanju lahko uporabnik dodaja in odstranjuje surovine ter spreminja
   količine postavk in izhodno količino. Vnos in prikaz količin uporabljata
   obstoječe pomožne funkcije (`quantities.ts`).

5. Stran preveri vnos pred pošiljanjem (vsaj ena postavka, količine > 0) in
   prikaže sporočila napak strežnika (`409`, `422`, `403`) v slovenščini.

6. Neaktivno verzijo je mogoče aktivirati z gumbom »Aktiviraj« po potrditvi.
   Po aktivaciji se seznam osveži in prejšnja aktivna verzija je prikazana kot
   neaktivna.

7. Aktivnih in uporabljenih verzij uporabnik ne more urejati; za urejanje v
   vmesniku ni kontrol, spremembo omogoča samo nova verzija.

8. Stran prikazuje stanja nalaganja, praznega seznama in napake.

## Tehnične omejitve

- API klient je v `frontend/src/api/` po vzoru `batches.ts`; pogodba API-ja
  je v `plan.md` specifikacije 001.
- Datumi se prikazujejo po časovnem pasu Europe/Ljubljana (`dates.ts`).
- Testi z Vitest po vzoru `batches-api.test.tsx`; stran se na koncu preveri z
  Playwright MCP.

## Izven obsega

- Spremembe backenda (glej 001).
- Primerjava verzij, zgodovina sprememb, brisanje receptur.