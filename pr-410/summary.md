## Visual check

46 shots (11 scenes) compared: **34 changed** in 9 scene(s), 0 new, 0 removed, 12 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `assumptions-german` | changed 3 of 3 | desktop: size 1360×4191 → 1360×4321, 390264 px, area 1360×3386 at 0,935 (78.4% of the shot), in `div.assumptions-sections`<br>medium: size 880×1423 → 880×1553, 142415 px, area 880×579 at 0,974 (37.3% of the shot), in `div.assumptions-sections`<br>phone: size 390×1501 → 390×1671, 85005 px, area 390×659 at 0,1012 (39.4% of the shot), in `div.assumptions-sections` |
| `assumptions` | changed 6 of 6 | desktop: size 1360×4187 → 1360×4317, 370524–373109 px, area 1360×3382 at 0,935 (78.3% of the shot), in `div.assumptions-sections`<br>medium: size 880×1423 → 880×1553, 136618–141467 px, area 880×579 at 0,974 (37.3% of the shot), in `div.assumptions-sections`<br>phone: size 390×1501 → 390×1671, 82157–83967 px, area 390×659 at 0,1012 (39.4% of the shot), in `div.assumptions-sections` |
| `compare` | changed 6 of 6 | desktop: size 1360×1969 → 1360×2065, 236344–269722 px, area 1360×1728 at 0,337 (83.7% of the shot), in `section.compare`<br>medium: size 880×2017 → 880×2113, 175780–189521 px, area 880×1765 at 0,348 (83.5% of the shot), in `section.compare` / `table`<br>phone: size 390×2466 → 390×2518, 93044–100222 px, area 390×2149 at 0,369 (85.3% of the shot), in `table` |
| `listing-costs-apartment` | changed 3 of 3 | desktop: size 1360×2294 → 1360×2414, 233682 px, area 1360×883 at 0,1531 (36.6% of the shot), in `article (article.detail)`<br>medium: size 880×2259 → 880×2377, 157381 px, area 880×899 at 0,1478 (37.8% of the shot), in `article (article.detail)`<br>phone: size 390×3030 → 390×3150, 111219 px, area 390×1354 at 0,1796 (43% of the shot), in `article (article.detail)` |
| `listing-costs-confirm` | changed 3 of 3 | desktop: size 1360×2385 → 1360×2505, 273606 px, area 1360×2115 at 0,390 (84.4% of the shot), in `article (article.detail)`<br>medium: size 880×2400 → 880×2520, 197385 px, area 880×2178 at 0,342 (86.4% of the shot), in `article (article.detail)`<br>phone: size 390×3173 → 390×3293, 142267 px, area 390×2740 at 0,553 (83.2% of the shot), in `article (article.detail)` |
| `listing-costs-multi` | changed 3 of 3 | desktop: size 1360×2406 → 1360×2468, 144909 px, area 1360×966 at 0,1502 (39.1% of the shot), in `article (article.detail)`<br>medium: size 880×2369 → 880×2431, 105866 px, area 880×982 at 0,1449 (40.4% of the shot), in `article (article.detail)`<br>phone: size 390×3229 → 390×3291, 97915 px, area 390×1837 at 0,1454 (55.8% of the shot), in `div.calc-tab in tabpanel "Costs and return"` |
| `listing-costs-trial` | changed 6 of 6 | desktop: size 1360×2385 → 1360×2505, 242022–255373 px, area 1360×939 at 0,1566 (37.5% of the shot), in `article (article.detail)`<br>medium: size 880×2400 → 880×2520, 172146–179595 px, area 880×1007 at 0,1513 (40% of the shot), in `article (article.detail)`<br>phone: size 390×3173 → 390×3293, 127303–130424 px, area 390×1462 at 0,1831 (44.4% of the shot), in `div.calc-tab in tabpanel "Costs •, Trying other numbers"` |
| `listing-tab-costs` | changed 3 of 3 | desktop: size 1360×2433 → 1360×2524, 212903 px, area 1360×1082 at 0,1442 (42.9% of the shot), in `article (article.detail)`<br>medium: size 880×2380 → 880×2487, 163397 px, area 880×1098 at 0,1389 (44.1% of the shot), in `article (article.detail)`<br>phone: size 390×3141 → 390×3261, 124514 px, area 390×1655 at 0,1606 (50.8% of the shot), in `article (article.detail)` |
| `print-summary` | changed 1 of 1 | medium: 22160 px, area 880×266 at 0,420 (26.9% of the shot), in `div.ps-cols` |

**Text changes**

`assumptions-german`:

```diff
+ text: Sondertilgung, Euro pro Jahr
+ textbox "Sondertilgung, Euro pro Jahr": "0"
+ paragraph: Gezahlt am Ende jedes Darlehensjahres. Sie ist freiwillig und steckt daher in keinen monatlichen Kosten; d…
```

`assumptions`:

```diff
+ text: Special repayment, euro per year
+ textbox "Special repayment, euro per year": "0"
+ paragraph: Sondertilgung, paid at the end of each loan year. It is voluntary, so no monthly cost includes it, and the…
```

`compare` (desktop dark, desktop light, medium dark, medium light):

```diff
+ text: Special repayment, euro per year
+ textbox "Special repayment, euro per year": "0"
```

`compare` (phone dark, phone light):

```diff
+ button "Special repayment €0"
```

`listing-costs-apartment`:

```diff
+ text: Special repayment, euro per year
+ textbox "Special repayment, euro per year": "0"
+ term: Paid off after
+ definition: 30 years
```

`listing-costs-confirm`:

```diff
- paragraph: This changes every listing, not only this one. Equity €120,000, interest 3.7%, paid off over 21.8 years.
+ paragraph: This changes every listing, not only this one. Equity €120,000, interest 3.7%, special repayment €0 a year…
```

`listing-costs-multi`:

```diff
+ term: Special repayment per year
+ definition: €0
+ term: Paid off after
+ definition: 30 years
```

`listing-costs-trial`:

```diff
+ text: Special repayment, euro per year
+ textbox "Special repayment, euro per year": "0"
+ term: Paid off after
+ definition: 21.8 years
```

2 more text change(s) in `summary.json` (`text`).
