# Toitumine

Isiklik toiteväärtuse rakendus: skanni ribakoode, hoia oma toodete nimekirja ja arvuta retseptide KBJU (kcal, valgud, rasvad, süsivesikud).

- Rakendus töötab GitHub Pagesis (see repo).
- Andmed (`products.json`, `recipes.json`) on eraldi privaatses repos, kuhu rakendus kirjutab GitHubi tokeniga.
- Token hoitakse ainult seadme brauseris, mitte selles repos.
- Uue ribakoodi korral saab toiteväärtust otsida [Open Food Factsist](https://world.openfoodfacts.org) (saadetakse ainult ribakood).

Ribakoodi skanner: [html5-qrcode](https://github.com/mebjas/html5-qrcode) (Apache 2.0, vt `html5-qrcode.LICENSE`).
