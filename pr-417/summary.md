## Visual check

33 shots (8 scenes) compared: **24 changed** in 6 scene(s), 0 new, 0 removed, 9 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `listing-costs-multi-units-edit` | changed 3 of 3 | desktop: size 1360×2468 → 1360×2553, 589952 px, area 1360×2114 at 0,439 (82.8% of the shot), in `div.ui-tabs`<br>medium: size 880×2431 → 880×2536, 417839 px, area 880×2166 at 0,370 (85.4% of the shot), in `div.ui-tabs`<br>phone: size 390×3423 → 390×3591, 255405 px, area 390×3184 at 0,407 (88.7% of the shot), in `div.calc in tabpanel "Costs and return"` |
| `listing-costs-multi` | changed 3 of 3 | desktop: size 1360×2468 → 1360×2553, 575169 px, area 1360×2114 at 0,439 (82.8% of the shot), in `article (article.detail)`<br>medium: size 880×2431 → 880×2516, 381451 px, area 880×2146 at 0,370 (85.3% of the shot), in `div.ui-tabs`<br>phone: size 390×3291 → 390×3459, 240755 px, area 390×3052 at 0,407 (88.2% of the shot), in `div.calc-tab in tabpanel "Costs and return"` |
| `listing-multi` | changed 3 of 3 | desktop: size 1360×1924 → 1360×2009, 345845 px, area 1360×1570 at 0,439 (78.1% of the shot), in `article (article.detail)`<br>medium: size 880×1895 → 880×1980, 239297 px, area 880×1610 at 0,370 (81.3% of the shot), in `article (article.detail)`<br>phone: size 390×2199 → 390×2280, 120409 px, area 390×1873 at 0,407 (82.1% of the shot), in `article (article.detail)` |
| `map` | changed 6 of 6 | desktop: 109–120 px, area 335×58 at 445,390 (1.4% of the shot), in `span.sl-score in listitem "Apartment building with four units Ober…"`<br>medium: 109–120 px, area 160×207 at 399,384 (4.2% of the shot), in `span.sl-score in listitem "Apartment building with four units Ober…"`<br>phone: 42–48 px, area 15×8 at 106,345 (0% of the shot), in `span.map-pin-label in button "Apartment building with four units. €1,…"` |
| `shortlist-everything` | changed 3 of 3 | desktop: 109 px, area 339×498 at 445,390 (12.4% of the shot), in `span.sl-score in listitem "Apartment building with four units Ober…"`<br>medium: 42 px, area 15×8 at 547,384 (0% of the shot), in `span.map-pin-label in button "Apartment building with four units. €1,…"`<br>phone: 67 px, area 15×9 at 335,1146 (0% of the shot), in `span.sl-score in listitem "Apartment building with four units Ober…"` |
| `shortlist` | changed 6 of 6 | desktop: 109–120 px, area 335×58 at 445,390 (1.4% of the shot), in `span.sl-score in listitem "Apartment building with four units Ober…"`<br>medium: 109–120 px, area 160×207 at 399,384 (4.2% of the shot), in `span.sl-score in listitem "Apartment building with four units Ober…"`<br>phone: 67–72 px, area 15×9 at 335,582 (0% of the shot), in `span.sl-score in listitem "Apartment building with four units Ober…"` |

**Text changes**

`listing-costs-multi-units-edit`:

```diff
- text: 59 mixed
+ text: 64 mixed
+ paragraph: "Score held at 64: your share each month is over your limit."
+ term: Your share each month
+ definition: €2,285 your limit €2,200
+ term: Net yield
+ definition: 2.8%
- term: From your own pocket
- definition: −€2,285
+ term: Your share each month
+ definition: €2,285
+ definition: your limit €2,200
… 2 more changed line(s)
```

`listing-costs-multi`:

```diff
- text: 59 mixed
+ text: 64 mixed
+ paragraph: "Score held at 64: your share each month is over your limit."
+ term: Your share each month
+ definition: €2,285 your limit €2,200
+ term: Net yield
+ definition: 2.8%
- term: From your own pocket
- definition: −€2,285
+ term: Your share each month
+ definition: €2,285
+ definition: your limit €2,200
… 2 more changed line(s)
```

`listing-multi`:

```diff
- text: 59 mixed
+ text: 64 mixed
+ paragraph: "Score held at 64: your share each month is over your limit."
+ term: Your share each month
+ definition: €2,285 your limit €2,200
+ term: Net yield
+ definition: 2.8%
- text: Loan, condo fee, heating, ground rent, property tax and, for a house, the upkeep and insurance it carries toget…
+ text: What the rents leave of the loan and the running costs, your own share each month, is above the budget you set.
- definition: €359,904 (€790,096 below the asking price)
+ definition: €1,133,165 (€16,835 below the asking price)
- definition: €359,904 (€790,096 below the asking price)
… 1 more changed line(s)
```

`map` (desktop dark, desktop light, medium dark, medium light):

```diff
- text: Oberhausen, Augsburg · Multi-family · 296 m² · 12 rooms €1,150,000 · €6,167 a month no change in 3 days €3,885 …
+ text: Oberhausen, Augsburg · Multi-family · 296 m² · 12 rooms €1,150,000 · €6,167 a month no change in 3 days €3,885 …
- button "Apartment building with four units. €1,150,000 · €3,885 / m² · score 59": "59"
+ button "Apartment building with four units. €1,150,000 · €3,885 / m² · score 64": "64"
```

`map` (phone dark, phone light):

```diff
- button "Apartment building with four units. €1,150,000 · €3,885 / m² · score 59": "59"
+ button "Apartment building with four units. €1,150,000 · €3,885 / m² · score 64": "64"
```

`shortlist-everything` (desktop light, medium light):

```diff
- text: Oberhausen, Augsburg · Multi-family · 296 m² · 12 rooms €1,150,000 · €6,167 a month no change in 3 days €3,885 …
+ text: Oberhausen, Augsburg · Multi-family · 296 m² · 12 rooms €1,150,000 · €6,167 a month no change in 3 days €3,885 …
- button "Apartment building with four units. €1,150,000 · €3,885 / m² · score 59": "59"
+ button "Apartment building with four units. €1,150,000 · €3,885 / m² · score 64": "64"
```

`shortlist-everything` (phone light):

```diff
- text: Oberhausen, Augsburg · Multi-family · 296 m² · 12 rooms €1,150,000 · €6,167 a month no change in 3 days €3,885 …
+ text: Oberhausen, Augsburg · Multi-family · 296 m² · 12 rooms €1,150,000 · €6,167 a month no change in 3 days €3,885 …
```

`shortlist` (desktop dark, desktop light, medium dark, medium light):

```diff
- text: Oberhausen, Augsburg · Multi-family · 296 m² · 12 rooms €1,150,000 · €6,167 a month no change in 3 days €3,885 …
+ text: Oberhausen, Augsburg · Multi-family · 296 m² · 12 rooms €1,150,000 · €6,167 a month no change in 3 days €3,885 …
- button "Apartment building with four units. €1,150,000 · €3,885 / m² · score 59": "59"
+ button "Apartment building with four units. €1,150,000 · €3,885 / m² · score 64": "64"
```

1 more text change(s) in `summary.json` (`text`).
