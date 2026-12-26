## Visual check

219 shots (66 scenes) compared: **5 changed** in 3 scene(s), 6 new, 0 removed, 208 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `listing-estimate-calculation` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-estimate-form` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-tab-value` | changed 3 of 3 | desktop: size 1360×1000 → 1360×1653, 884202 px, area 1360×870 at 0,783 (52.6% of the shot), in `dl.estimate-steps in listitem "Cost value €847,000 Calculation of the …"`<br>medium: size 880×900 → 880×1584, 597683 px, area 880×870 at 0,714 (54.9% of the shot), in `dl.estimate-steps in listitem "Cost value €847,000 Calculation of the …"`<br>phone: size 390×942 → 390×1710, 292860 px, area 390×1046 at 0,664 (61.2% of the shot), in `dl.estimate-steps in listitem "Income value €674,000 Calculation of th…"` |
| `listing-tab-visit-checklist` | changed 1 of 3 | phone: 4927 px, area 358×44 at 16,717 (0.9% of the shot), in `div.ui-tabs-bar` |
| `listing-tab-visit-events` | changed 1 of 3 | phone: 4939 px, area 358×44 at 16,717 (1.8% of the shot), in `div.ui-tabs-bar` |

**Text changes**

`listing-tab-value`:

```diff
+ heading "Estimated value" [level=3]
+ paragraph: €847,000
+ paragraph: "Leading method: Cost value"
+ paragraph: Asking price is 23.4% below the estimate.
+ paragraph: "All methods: €674,000 to €847,000"
+ paragraph: The methods disagree by more than 25 percent, so the estimate is weak.
+ list:
+ listitem:
+ strong: Cost value
+ text: €847,000
+ group: Calculation of the Cost value +
+ listitem:
… 16 more changed line(s)
```
