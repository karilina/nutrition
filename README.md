# Toitumine

Isiklik toiteväärtuse rakendus: skanni ribakoode, hoia oma toodete nimekirja ja arvuta retseptide KBJU (kcal, valgud, rasvad, süsivesikud).

- Rakendus töötab GitHub Pagesis (see repo).
- Andmed on eraldi privaatses repos (`nutrition-data`), kuhu rakendus kirjutab GitHubi tokeniga.
- Token hoitakse ainult seadme brauseris, mitte selles repos.
- Uue ribakoodi korral saab toiteväärtust otsida [Open Food Factsist](https://world.openfoodfacts.org) (saadetakse ainult ribakood).

## Võimalused

- **Tooted**: ribakoodi skannimine, oma toodete nimekiri, otsing (täppidest sõltumata).
- **Retseptid**: koostisosad grammides, KBJU kokku, 100 g ja portsjoni kohta.
- **Päevik**: neli toidukorda, tooted ja retseptid, päeva summa ja eesmärk.
  Kirjed on koopiad: toote või retsepti hilisem muutmine ajalugu ei muuda.
  Päeviku retsepti saab muuta ainult selles toidukorras või salvestada uue retseptina.
- **Valmista**: toorest tootest valmis partii (toor- ja valmis kaal), päevikusse valmis toidu grammid.
- **Päeviku ajalugu**: hoia igavesti / 7 / 30 / 90 päeva, kustuta kuu või kogu päevik.

## Andmed (`nutrition-data`)

```
products.json         tooted
recipes.json          retseptid
profile.json          päeva eesmärk, päeviku hoidmise aeg
diary/2026-12.json    päevik kuude kaupa
```

Kõik failid on kujul `{ "version": 1, "items": [...] }`.

## Ülesehitus

```
index.html            leht ja stiilid (turvapoliitika CSP on päises)
js/main.js            käivitus, menüü, sünkroonimise olek
js/app.js             ühine olek: seaded, GitHubi ühendus, sünkroonimine
js/github.js          ainult GitHubi API (failide lugemine/kirjutamine)
js/sync.js            muudatuste järjekord, konfliktid, vahemälu seadmes
js/nutrition.js       KBJU arvutused (puhtad funktsioonid)
js/util.js            abifunktsioonid (otsing, arvud, kuupäevad)
js/off.js             Open Food Facts
js/models/            andmete reeglid ja vormingu kontroll
js/ui/                vaated (iga vahekaart eraldi failis)
tests/                testid (node --test)
```

Reeglid: vaated ei pöördu otse GitHubi poole; `nutrition.js`, `util.js` ja `models/` ei puuduta lehte ega võrku.

## Testid

```
node --test tests/*.test.js
```

GitHub Actions käivitab need iga pushi korral.

Ribakoodi skanner: [html5-qrcode](https://github.com/mebjas/html5-qrcode) (Apache 2.0, vt `html5-qrcode.LICENSE`).
