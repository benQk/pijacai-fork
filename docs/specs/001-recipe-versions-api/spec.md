# US-16a – Nova verzija receptur (API)

- **Povezana funkcionalnost:** F8 – Upravljanje receptur in šifrantov
- **Uporabniška vloga:** kontrolor kakovosti (`quality`)
- **MVP:** ne
- **Nadaljevanje:** `002-recipe-versions-ui` (uporabniški vmesnik)

## Zgodba

Kot kontrolor kakovosti želim prek API-ja ustvariti novo verzijo recepture za
izdelek na podlagi obstoječe verzije, da lahko spreminjam sestavo izdelka, ne
da bi vplival na že ustvarjene proizvodne naloge in šarže.

## Acceptance criteria

1. API vrne seznam verzij receptur za izbran izdelek: številka verzije, datum
   nastanka in status (aktivna/neaktivna).

2. Ob ustvarjanju nove verzije sistem kopira vse postavke trenutno aktivne
   verzije. Nova verzija nastane **neaktivna**. Če aktivna verzija ne obstaja,
   sistem omogoči ustvarjanje recepture na novo (verzija 1).

3. V novi (neaktivni in še neuporabljeni) verziji je mogoče dodajati in
   odstranjevati surovine ter spreminjati količine postavk (`qty > 0`) in
   izhodno količino (`output_qty > 0`). Količine so cela števila tisočink.
   Aktivne verzije se ne urejajo; za spremembo se ustvari nova verzija.

4. Receptura mora vsebovati vsaj eno postavko. Če je prazna ali vsebuje
   neveljavne količine, API shranjevanje zavrne z `422` in ustreznim sporočilom.

5. Nova verzija dobi zaporedno številko, povečano za 1 glede na zadnjo
   obstoječo verzijo istega izdelka. Kombinacija `product_id` in `version`
   mora biti enolična. Ob kršitvi enoličnosti (npr. sočasno ustvarjanje) API
   vrne `409`.

6. Aktivacija je ločen korak po ustvarjanju. Ob aktivaciji nove verzije se
   prejšnja aktivna verzija samodejno deaktivira. Za posamezen izdelek je
   lahko aktivna največ ena verzija.

7. Vsebine obstoječih verzij, ki so že uporabljene v proizvodnih nalogih, ni
   dovoljeno spreminjati; brisanje receptur ni dovoljeno nikoli. Deaktivacija
   ob aktivaciji nove verzije ni sprememba vsebine.

8. Proizvodni nalogi ohranijo referenco na recepturo, ki je bila aktivna ob
   njihovem ustvarjanju (`production_order.recipe_id`). Sprememba aktivne
   recepture ne vpliva na obstoječe naloge ali njihove šarže.

9. API za to funkcionalnost lahko uporablja samo vloga `quality`. Ostale vloge
   prejmejo `403`, neprijavljeni `401`. Obstoječi endpointi za branje
   receptur, ki jih uporabljajo druge vloge, ostanejo nespremenjeni.

10. Ustvarjanje in aktivacija nove verzije se izvedeta v eni transakciji, tako
    da ob napaki ne ostane delno shranjena ali nekonsistentna sprememba.

## Tehnične omejitve

- Ustvarjanje in aktivacija uporabljata `POST` (CORS v `backend/app/main.py`
  dovoljuje samo `GET` in `POST`).
- Količine so cela števila tisočink.
- Če shema še ne vsebuje polj `version`, statusa aktivnosti, datuma nastanka
  in omejitve `unique(product_id, version)`, je potrebna migracija. Plan jo
  mora izrecno navesti, izvedba pa počaka na odobritev uporabnika.
- Preveri, ali `production_order.recipe_id` že obstaja; če obstaja, zadostuje
  test.
- Plan mora na koncu navesti pogodbo API-ja (poti, metode, sheme), ki jo bo
  uporabil `002-recipe-versions-ui`.

## Izven obsega

- Uporabniški vmesnik (glej 002).
- Brisanje receptur, primerjava verzij, zgodovina sprememb.
- Ponovna aktivacija starejše verzije.