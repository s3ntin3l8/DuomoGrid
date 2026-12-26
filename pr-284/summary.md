## Visual check

207 shots (62 scenes) compared: **12 changed** in 4 scene(s), 12 new, 0 removed, 183 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `listing-costs-multi` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-costs-plot` | new 6 of 6 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-costs-rent` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-multi` | changed 3 of 3 | desktop: 5090 px, area 810×260 at 98,466 (10.7% of the shot), in `div.ui-tabs-bar`<br>medium: 4854 px, area 721×260 at 130,397 (15% of the shot), in `div.ui-tabs-bar`<br>phone: size 390×1779 → 390×1763, 79266 px, area 390×1345 at 0,434 (75.6% of the shot), in `tabpanel "Overview" (div#radix-_r_b_-content-overview)` |
| `listing-plot-german` | changed 3 of 3 | desktop: 9194 px, area 851×445 at 98,265 (26.6% of the shot), in `div.lp-lead`<br>medium: 8713 px, area 709×445 at 130,196 (36.7% of the shot), in `div.lp-lead`<br>phone: size 390×1095 → 390×1046, 63805 px, area 390×882 at 0,213 (80.5% of the shot), in `article (article.detail)` |
| `listing-plot` | changed 3 of 3 | desktop: 8083 px, area 732×445 at 98,265 (22.9% of the shot), in `div.lp-lead`<br>medium: 8015 px, area 721×445 at 130,196 (37.3% of the shot), in `div.lp-lead`<br>phone: size 390×1062 → 390×1046, 39675 px, area 390×849 at 0,213 (79.9% of the shot), in `article (article.detail)` |
| `listing-rent` | changed 3 of 3 | desktop: 6902 px, area 752×461 at 98,265 (24% of the shot), in `div.lp-lead`<br>medium: 6790 px, area 721×458 at 130,196 (37% of the shot), in `div.lp-lead`<br>phone: 4941 px, area 340×404 at 34,233 (32% of the shot), in `div.lp-verdict in complementary "Verdict and your decision"` |

**Text changes**

`listing-multi`:

```diff
- term: Each month
- definition: €6,167 Whole building · your limit €2,200
- term: Cash to close
- definition: €1,254,305
+ term: Rent coming in
+ definition: €3,480 a month, cold
+ term: Gross yield
+ definition: 3.6%
- tab "Costs"
+ tab "Costs and return"
```

`listing-plot-german`:

```diff
- text: 69 worth a look
+ paragraph: Grundstücke ohne Bewertung
- term: Je m²
- definition: keine Angabe
- term: Monatlich
- definition: €642 Bisher bekannt · dein Limit €2,200
+ term: Je m² Grundstück
+ definition: €527
+ term: Kaufnebenkosten
+ definition: €21,587 9.1% des Preises
- tab "Objekt"
+ tab "Das Grundstück"
```

`listing-plot`:

```diff
- text: 69 worth a look
+ paragraph: Plots are not scored
- term: Per m²
- definition: not stated
- term: Each month
- definition: €642 Known so far · your limit €2,200
+ term: Per m² of land
+ definition: €527
+ term: Buying costs
+ definition: €21,587 9.1% of the price
- tab "Property"
+ tab "The plot"
```

`listing-rent`:

```diff
- text: Not scored
- paragraph: Rent is not scored against purchases.
+ paragraph: Rentals are not scored
- term: Each month
- definition: €1,180 Warm rent
- term: Deposit
- definition: €2,820
+ term: Warm rent
+ definition: €1,180
+ term: To move in
+ definition: €4,000 deposit and first month
- button "Offer"
… 3 more changed line(s)
```
