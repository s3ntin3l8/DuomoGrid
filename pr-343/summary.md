## Visual check

365 shots (106 scenes) compared: **10 changed** in 6 scene(s), 3 new, 0 removed, 352 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `listing-costs-multi-units-edit` | new 3 of 3 |  |
| `listing-costs-multi` | changed 3 of 3 | desktop: 6118 px, area 1102×1090 at 178,656 (36.7% of the shot), in `section.block in tabpanel "Costs and return"`<br>medium: size 880×2353 → 880×2369, 114526 px, area 880×1782 at 0,587 (75.2% of the shot), in `div.calc-cols in tabpanel "Costs and return"`<br>phone: size 390×2801 → 390×3229, 286600 px, area 390×2605 at 0,624 (80.7% of the shot), in `article (article.detail)` |
| `listing-costs-rent` | changed 1 of 3 | phone: 19914 px, area 390×546 at 0,1701 (24.2% of the shot), in `section.block in tabpanel "Costs"` |
| `listing-multi` | changed 3 of 3 | desktop: 243 px, area 93×11 at 182,656 (0% of the shot), in `span.lp-sub in complementary "Verdict and your decision"`<br>medium: 243 px, area 93×11 at 214,587 (0.1% of the shot), in `span.lp-sub in complementary "Verdict and your decision"`<br>phone: size 390×2183 → 390×2199, 87624 px, area 390×1575 at 0,624 (71.6% of the shot), in `div.ui-tabs-panels` |
| `listing-tab-history` | changed 1 of 3 | medium: 9378 px, area 76×1328 at 8,557 (4.9% of the shot), in `banner (header.desk-bar)` |
| `listing-tab-visit` | changed 1 of 3 | phone: 17198 px, area 198×87 at 34,1701 (1.7% of the shot), in `span.image-box in button "kitchen.png"` |
| `shortlist-everything` | changed 1 of 3 | medium: 3671 px, area 271×525 at 532,240 (8.7% of the shot), in `div.map-stage in tabpanel "Everything 8"` |

**Text changes**

`listing-costs-multi`:

```diff
- definition: €3,480 a month, cold
+ definition: €3,480 a month, cold, 4 rented units
- definition: a month, cold
+ definition: a month, cold, 4 rented units
+ heading "The units" [level=3]
+ paragraph: From the seller's text.
+ table:
+ rowgroup:
+ row "Unit Size Cold rent Per m²":
+ columnheader "Unit"
+ columnheader "Size"
+ columnheader "Cold rent"
… 27 more changed line(s)
```

`listing-multi`:

```diff
- definition: €3,480 a month, cold
+ definition: €3,480 a month, cold, 4 rented units
```
