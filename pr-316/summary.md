## Visual check

350 shots (103 scenes) compared: **20 changed** in 8 scene(s), 0 new, 0 removed, 330 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `compare-german` | changed 3 of 3 | desktop: 1822 px, area 620×505 at 415,484 (11.6% of the shot), in `cell "Über dem Monatsbudget"`<br>medium: 1822 px, area 383×593 at 401,475 (12.2% of the shot), in `cell "Über dem Monatsbudget"`<br>phone: 1783 px, area 339×664 at 26,482 (23% of the shot), in `cell "Über dem Monatsbudget"` |
| `listing-ask-german` | changed 3 of 3 | desktop: size 1360×2000 → 1360×2020, 108375 px, area 1360×1588 at 0,432 (78.6% of the shot), in `div.ui-tabs-panels`<br>medium: size 880×1991 → 880×2011, 92335 px, area 880×1628 at 0,383 (81% of the shot), in `div.ui-tabs-panels`<br>phone: size 390×2271 → 390×2331, 97228 px, area 390×1354 at 0,977 (58.1% of the shot), in `div.ui-tabs-panels` |
| `listing-german` | changed 3 of 3 | desktop: size 1360×1946 → 1360×1966, 106267 px, area 1360×1534 at 0,432 (78% of the shot), in `article (article.detail)`<br>medium: 12983 px, area 644×657 at 142,363 (25.1% of the shot), in `listitem "Über dem Monatsbudget Kreditrate, Hausg…" (li.warn)`<br>phone: size 390×2127 → 390×2147, 61086 px, area 390×1745 at 0,402 (81.3% of the shot), in `article (article.detail)` |
| `listing-plot-german` | changed 3 of 3 | desktop: 10981 px, area 546×729 at 110,408 (17.6% of the shot), in `list (ul.flags) in tabpanel "Überblick"`<br>medium: 10981 px, area 546×729 at 142,339 (28.4% of the shot), in `list (ul.flags) in tabpanel "Überblick"`<br>phone: 10927 px, area 300×656 at 46,368 (30.9% of the shot), in `list (ul.flags) in tabpanel "Überblick"` |
| `listing-remove-confirm-german` | changed 3 of 3 | desktop: size 1360×1946 → 1360×1966, 105651 px, area 1360×1534 at 0,432 (78% of the shot), in `article (article.detail)`<br>medium: 11129 px, area 644×110 at 142,910 (4.2% of the shot), in `listitem "Über dem Monatsbudget Kreditrate, Hausg…" (li.warn)`<br>phone: size 390×2127 → 390×2147, 60940 px, area 390×1745 at 0,402 (81.3% of the shot), in `article (article.detail)` |
| `listing-tab-visit-checklist` | changed 1 of 3 | phone: 4927 px, area 358×44 at 16,858 (0.8% of the shot), in `div.ui-tabs-bar` |
| `settings-places` | changed 1 of 3 | desktop: 4307 px, area 207×399 at 41,1396 (1.6% of the shot), in `navigation "Sections" (nav.settings-nav)` |
| `viewer-photos-german` | changed 3 of 3 | desktop: size 1360×1958 → 1360×1978, 103802 px, area 1360×978 at 0,1000 (49.4% of the shot), in `article (article.detail)`<br>medium: 11129 px, area 644×110 at 142,922 (4.2% of the shot), in `listitem "Über dem Monatsbudget Kreditrate, Hausg…" (li.warn)`<br>phone: size 390×2453 → 390×2473, 46159 px, area 390×1311 at 0,1162 (53% of the shot), in `article (article.detail)` |

**Text changes**

`compare-german` (desktop light, medium light):

```diff
- row "Der beste Wert einer Zeile ist markiert. 80 , workable Bright three-room flat with balcony aus dem Vergleich ent…
+ row "Der beste Wert einer Zeile ist markiert. 80 , machbar Bright three-room flat with balcony aus dem Vergleich entf…
- columnheader "80 , workable Bright three-room flat with balcony aus dem Vergleich entfernen Bright three-room flat wi…
- text: 80 , workable
+ columnheader "80 , machbar Bright three-room flat with balcony aus dem Vergleich entfernen Bright three-room flat wit…
+ text: 80 , machbar
- text: Göggingen · Wohnung · workable
- columnheader "70 , worth a look Detached house with garden aus dem Vergleich entfernen Detached house with garden Kön…
- text: 70 , worth a look
+ text: Göggingen · Wohnung · machbar
+ columnheader "70 , einen Blick wert Detached house with garden aus dem Vergleich entfernen Detached house with garden…
+ text: 70 , einen Blick wert
… 6 more changed line(s)
```

`compare-german` (phone light):

```diff
- row "80 , workable Bright three-room flat with balcony aus dem Vergleich entfernen Bright three-room flat with balcon…
- columnheader "80 , workable Bright three-room flat with balcony aus dem Vergleich entfernen Bright three-room flat wi…
- text: 80 , workable
+ row "80 , machbar Bright three-room flat with balcony aus dem Vergleich entfernen Bright three-room flat with balcony…
+ columnheader "80 , machbar Bright three-room flat with balcony aus dem Vergleich entfernen Bright three-room flat wit…
+ text: 80 , machbar
- text: Göggingen · Wohnung · workable
- columnheader "70 , worth a look Detached house with garden aus dem Vergleich entfernen Detached house with garden Kön…
- text: 70 , worth a look
+ text: Göggingen · Wohnung · machbar
+ columnheader "70 , einen Blick wert Detached house with garden aus dem Vergleich entfernen Detached house with garden…
+ text: 70 , einen Blick wert
… 6 more changed line(s)
```

`listing-ask-german`:

```diff
- text: 80 workable
- paragraph: Energy is not a concern
+ text: 80 machbar
+ paragraph: Energie ist unkritisch
- strong: Consumption certificate
- text: The figure depends on how the last occupants lived. A demand certificate says more about the building.
+ strong: Verbrauchsausweis
+ text: Der Kennwert hängt davon ab, wie die letzten Bewohner gelebt haben. Ein Bedarfsausweis sagt mehr über das Gebäu…
- strong: Energy is not a concern
- text: Class B. Heating load is not the first argument against this home.
+ strong: Energie ist unkritisch
+ text: Klasse B. Der Heizbedarf ist nicht das erste Argument gegen dieses Objekt.
… 8 more changed line(s)
```

`listing-german`:

```diff
- text: 70 worth a look
- paragraph: Above the monthly budget
+ text: 70 einen Blick wert
+ paragraph: Über dem Monatsbudget
- strong: Above the monthly budget
- text: Loan, condo fee, heating, ground rent and, for a house, the upkeep, property tax and insurance it carries toget…
+ strong: Über dem Monatsbudget
+ text: Kreditrate, Hausgeld, Heizung, Erbbauzins und bei einem Haus auch Instandhaltung, Grundsteuer und Versicherung …
- strong: Energy is not a concern
- text: Class A. Heating load is not the first argument against this home.
+ strong: Energie ist unkritisch
+ text: Klasse A. Der Heizbedarf ist nicht das erste Argument gegen dieses Objekt.
```

`listing-plot-german`:

```diff
- paragraph: Application deadline in 14 days
+ paragraph: Bewerbungsfrist in 14 Tagen
- strong: Commission assumed
- text: The listing did not state one. Calculated with a 3.57 percent buyer share.
+ strong: Provision angenommen
+ text: Das Angebot nennt keine. Gerechnet ist mit 3.57 Prozent Käuferanteil.
- strong: Application deadline in 14 days
- text: Apply by 2026-10-15.
+ strong: Bewerbungsfrist in 14 Tagen
+ text: Bewerbung bis 2026-10-15.
- strong: Duty to build
- text: "The seller states: \"Start building within 5 years of the purchase.\""
… 2 more changed line(s)
```
