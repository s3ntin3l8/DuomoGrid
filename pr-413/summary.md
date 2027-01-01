## Visual check

46 shots (11 scenes) compared: **37 changed** in 9 scene(s), 0 new, 0 removed, 9 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `assumptions-german` | changed 3 of 3 | desktop: 7768 px, area 981×3077 at 42,312 (51.4% of the shot), in `div.fields`<br>medium: 33 px, area 6×9 at 280,1301 (0% of the shot), in `span.ui-disclosure-summary in button "Kaufen und Mieten 8 Werte +"`<br>phone: 33 px, area 6×9 at 184,1378 (0% of the shot), in `span.ui-disclosure-summary in button "Kaufen und Mieten 8 Werte +"` |
| `assumptions` | changed 6 of 6 | desktop: 9455–9707 px, area 981×3073 at 42,312 (51.3% of the shot), in `div.fields`<br>medium: 33–34 px, area 6×9 at 287,1301 (0% of the shot), in `span.ui-disclosure-summary in button "Owning and renting 8 figures +"`<br>phone: 33–34 px, area 6×9 at 191,1378 (0% of the shot), in `span.ui-disclosure-summary in button "Owning and renting 8 figures +"` |
| `compare` | changed 6 of 6 | desktop: 310–311 px, area 380×148 at 286,662 (2% of the shot), in `div.ui-limit in cell "€1,734 · €466 under the limit Lowest"`<br>medium: 286–287 px, area 206×148 at 272,673 (1.6% of the shot), in `p.ui-limit-text in cell "€1,734 · €466 under the limit Lowest"`<br>phone: 269–270 px, area 110×196 at 46,659 (2.2% of the shot), in `span.ui-limit-good in cell "€1,734 · €466 under the limit Lowest"` |
| `listing-apartment` | changed 3 of 3 | desktop: 1913 px, area 940×1375 at 143,629 (36.8% of the shot), in `div.lp-details in complementary "Verdict and your decision"`<br>medium: 1913 px, area 480×1415 at 175,560 (30.2% of the shot), in `div.lp-details in complementary "Verdict and your decision"`<br>phone: 1383 px, area 274×1662 at 79,583 (38.8% of the shot), in `p.lp-at-offer in complementary "Verdict and your decision"` |
| `listing-costs-apartment` | changed 3 of 3 | desktop: 3728 px, area 954×1225 at 80,629 (35.6% of the shot), in `section.block in tabpanel "Costs"`<br>medium: 3244 px, area 609×1257 at 112,560 (36.6% of the shot), in `section.block in tabpanel "Costs"`<br>phone: size 390×3150 → 390×3181, 55547 px, area 390×2584 at 0,597 (81.2% of the shot), in `div.calc-tab in tabpanel "Costs"` |
| `listing-costs-trial` | changed 6 of 6 | desktop: 3626–3762 px, area 954×1316 at 80,629 (36.9% of the shot), in `section.block in tabpanel "Costs •, Trying other numbers"`<br>medium: 3142–3278 px, area 609×1400 at 112,560 (38.4% of the shot), in `section.block in tabpanel "Costs •, Trying other numbers"`<br>phone: size 390×3293 → 390×3324, 55412–55439 px, area 390×2727 at 0,597 (82% of the shot), in `div.calc-tab in tabpanel "Costs •, Trying other numbers"` |
| `listing-house` | changed 6 of 6 | desktop: 1688–1706 px, area 324×15 at 397,1026 (0.2% of the shot), in `listitem "Above the monthly budget Loan, condo fe…" (li.warn)`<br>medium: 1688–1706 px, area 324×15 at 429,957 (0.3% of the shot), in `listitem "Above the monthly budget Loan, condo fe…" (li.warn)`<br>phone: 3944–3951 px, area 300×64 at 46,862 (2.3% of the shot), in `listitem "Above the monthly budget Loan, condo fe…" (li.warn)` |
| `print-summary` | changed 1 of 1 | medium: 5782 px, area 880×95 at 0,616 (9.6% of the shot), in `article (article.print-summary)` |
| `shortlist-everything` | changed 3 of 3 | desktop: 127 px, area 15×237 at 254,266 (0.3% of the shot), in `span.sl-price in listitem "Bright three-room flat with balcony Gög…"`<br>medium: 127 px, area 15×305 at 338,343 (0.6% of the shot), in `span.sl-price in listitem "Bright three-room flat with balcony Gög…"`<br>phone: 203 px, area 15×1017 at 254,343 (1.7% of the shot), in `list (ul.sl-rows) in tabpanel "Everything 8"` |

**Text changes**

`assumptions-german` (desktop light):

```diff
- link "Kaufen und Mieten 7 Werte":
+ link "Kaufen und Mieten 8 Werte":
+ text: Grundsteuer Wohnung, Euro je Jahr
+ textbox "Grundsteuer Wohnung, Euro je Jahr": "250"
```

`assumptions-german` (medium light, phone light):

```diff
- button "Kaufen und Mieten 7 Werte"
+ button "Kaufen und Mieten 8 Werte"
```

`assumptions` (desktop dark, desktop light):

```diff
- link "Owning and renting 7 figures":
+ link "Owning and renting 8 figures":
+ text: Apartment property tax, euro per year
+ textbox "Apartment property tax, euro per year": "250"
```

`assumptions` (medium dark, medium light, phone dark, phone light):

```diff
- button "Owning and renting 7 figures"
+ button "Owning and renting 8 figures"
```

`compare` (desktop dark, desktop light, medium dark, medium light):

```diff
- row "All in, against your limit €1,713 · €487 under the limit Lowest €3,041 · €841 over the limit":
+ row "All in, against your limit €1,734 · €466 under the limit Lowest €3,041 · €841 over the limit":
- cell "€1,713 · €487 under the limit Lowest":
+ cell "€1,734 · €466 under the limit Lowest":
- strong: €1,713
- text: · €487 under the limit
+ strong: €1,734
+ text: · €466 under the limit
- row "Running costs €364 €353 Lowest":
+ row "Running costs €385 €353 Lowest":
- cell "€364"
+ cell "€385"
```

`compare` (phone dark, phone light):

```diff
- row "€1,713 · €487 under the limit Lowest €3,041 · €841 over the limit":
- cell "€1,713 · €487 under the limit Lowest":
+ row "€1,734 · €466 under the limit Lowest €3,041 · €841 over the limit":
+ cell "€1,734 · €466 under the limit Lowest":
- strong: €1,713
- text: · €487 under the limit
+ strong: €1,734
+ text: · €466 under the limit
- row "€364 €353 Lowest":
- cell "€364"
+ row "€385 €353 Lowest":
+ cell "€385"
```

`listing-apartment`:

```diff
- definition: €1,272 your limit €2,200
+ definition: €1,293 your limit €2,200
- strong: €1,206
- text: €994 under your €2,200 limit
+ strong: €1,227
+ text: €973 under your €2,200 limit
- paragraph: €7,000 above your offer · €1,242 a month, €958 under your €2,200 limit
+ paragraph: €7,000 above your offer · €1,263 a month, €937 under your €2,200 limit
- definition: €483,006 (€185,006 above the asking price)
+ definition: €478,823 (€180,823 above the asking price)
```

`listing-costs-apartment`:

```diff
- definition: €1,713 your limit €2,200
+ definition: €1,734 your limit €2,200
- definition: €1,713
+ definition: €1,734
- definition: €487
+ definition: €466
+ term: Property tax estimated
+ definition: €21
- definition: €364
+ definition: €385
- paragraph: Loan payment €1,349, running costs €364, total €1,713, limit €2,200, €487 under the limit
+ paragraph: Loan payment €1,349, running costs €385, total €1,734, limit €2,200, €466 under the limit
```

4 more text change(s) in `summary.json` (`text`).
