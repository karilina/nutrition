# Toitumine

Isiklik toiteväärtuse rakendus: skanni ribakoode, hoia oma toodete nimekirja ja arvuta retseptide KBJU (kcal, valgud, rasvad, süsivesikud).

- Rakendus töötab GitHub Pagesis (see repo).
- Andmed on eraldi privaatses repos (`nutrition-data`), kuhu rakendus kirjutab GitHubi tokeniga.
- Token hoitakse ainult seadme brauseris, mitte selles repos.
- Uue ribakoodi korral saab toiteväärtust otsida [Open Food Factsist](https://world.openfoodfacts.org) (saadetakse ainult ribakood).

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
