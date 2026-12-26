## Visual check

105 shots (36 scenes) compared: **18 changed** in 6 scene(s), 33 new, 0 removed, 54 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `listing-apartment` | changed 3 of 3 | desktop: size 1360×3061 → 1360×1520, 2267831 px, area 1360×2970 at 0,91 (97% of the shot)<br>medium: size 880×3816 → 880×1491, 2141357 px, area 880×3794 at 0,22 (99.4% of the shot)<br>phone: size 390×4350 → 390×1881, 1031760 px, area 390×4334 at 0,16 (99.6% of the shot) |
| `listing-cover` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-german` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-house` | changed 3 of 3 | desktop: size 1360×2488 → 1360×1272, 1822304 px, area 1360×2397 at 0,91 (96.3% of the shot)<br>medium: size 880×3216 → 880×1223, 1826158 px, area 880×3194 at 0,22 (99.3% of the shot)<br>phone: size 390×3550 → 390×1417, 879556 px, area 390×3534 at 0,16 (99.5% of the shot) |
| `listing-menu` | new 3 of 3 |  |
| `listing-multi` | changed 3 of 3 | desktop: size 1360×2698 → 1360×1448, 1888804 px, area 1360×2607 at 0,91 (96.6% of the shot)<br>medium: size 880×3499 → 880×1419, 1922669 px, area 880×3477 at 0,22 (99.4% of the shot)<br>phone: size 390×3938 → 390×1779, 908818 px, area 390×3922 at 0,16 (99.6% of the shot) |
| `listing-plot` | changed 3 of 3 | desktop: size 1360×2286 → 1360×1047, 1777724 px, area 1360×2195 at 0,91 (96% of the shot)<br>medium: size 880×2819 → 880×978, 1678868 px, area 880×2797 at 0,22 (99.2% of the shot)<br>phone: size 390×3050 → 390×1062, 806032 px, area 390×3034 at 0,16 (99.5% of the shot) |
| `listing-remove-confirm` | new 3 of 3 |  |
| `listing-rent` | changed 3 of 3 | desktop: size 1360×2039 → 1360×1063, 1439605 px, area 1360×1948 at 0,91 (95.5% of the shot)<br>medium: size 880×2541 → 880×1014, 1412010 px, area 880×2519 at 0,22 (99.1% of the shot)<br>phone: size 390×2791 → 390×1102, 692745 px, area 390×2775 at 0,16 (99.4% of the shot) |
| `listing-tab-costs` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-tab-history` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-tab-location` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-tab-property` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-tab-questions` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-tab-text` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-tab-value` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-unknown` | changed 3 of 3 | desktop: 296 px, area 61×14 at 28,223 (0.1% of the shot), in `link "Shortlist"`<br>medium: 296 px, area 61×14 at 112,154 (0.1% of the shot), in `link "Shortlist"`<br>phone: 1722 px, area 390×663 at 0,171 (78.6% of the shot), in `div#root` |

**Text changes**

`listing-apartment` (desktop light, medium light):

```diff
- button "Back"
- combobox "Status":
- option "Open"
- option "Viewing"
- option "Offer" [selected]
- option "Pass"
- link "Open listing":
- /url: https://www.immobilienscout24.de/expose/900000002
- paragraph: Buy · Apartment · Offer
+ button "← Shortlist · Offer"
+ button "More actions": ⋯
+ paragraph: Buy · Apartment
… 162 more changed line(s)
```

`listing-apartment` (phone light):

```diff
- banner:
- navigation "Main":
- link "Shortlist":
- /url: "#/"
- link "Map":
- /url: "#/map"
- link "Compare":
- /url: "#/compare"
- link "Ask":
- /url: "#/ask"
- link "Settings":
- /url: "#/settings"
… 175 more changed line(s)
```

`listing-house` (desktop light, medium light):

```diff
- button "Back"
- combobox "Status":
- option "Open" [selected]
- option "Viewing"
- option "Offer"
- option "Pass"
- link "Open listing":
- /url: https://www.immowelt.de/expose/demo-house
- paragraph: Buy · House · Open
+ button "← Shortlist · Open"
+ button "More actions": ⋯
+ paragraph: Buy · House
… 159 more changed line(s)
```

`listing-house` (phone light):

```diff
- banner:
- navigation "Main":
- link "Shortlist":
- /url: "#/"
- link "Map":
- /url: "#/map"
- link "Compare":
- /url: "#/compare"
- link "Ask":
- /url: "#/ask"
- link "Settings":
- /url: "#/settings"
… 172 more changed line(s)
```

`listing-multi` (desktop light, medium light):

```diff
- button "Back"
- combobox "Status":
- option "Open" [selected]
- option "Viewing"
- option "Offer"
- option "Pass"
- link "Open listing":
- /url: https://www.immobilienscout24.de/expose/900000007
- paragraph: Buy · Multi-family · Open
+ button "← Shortlist · Open"
+ button "More actions": ⋯
+ paragraph: Buy · Multi-family
… 163 more changed line(s)
```

`listing-multi` (phone light):

```diff
- banner:
- navigation "Main":
- link "Shortlist":
- /url: "#/"
- link "Map":
- /url: "#/map"
- link "Compare":
- /url: "#/compare"
- link "Ask":
- /url: "#/ask"
- link "Settings":
- /url: "#/settings"
… 176 more changed line(s)
```

`listing-plot` (desktop light, medium light):

```diff
- button "Back"
- combobox "Status":
- option "Open" [selected]
- option "Viewing"
- option "Offer"
- option "Pass"
- link "Open listing":
- /url: https://www.baupilot.com/demo-plot
- paragraph: Buy · Plot · Open
+ button "← Shortlist · Open"
+ button "More actions": ⋯
+ paragraph: Buy · Plot
… 147 more changed line(s)
```

`listing-plot` (phone light):

```diff
- banner:
- navigation "Main":
- link "Shortlist":
- /url: "#/"
- link "Map":
- /url: "#/map"
- link "Compare":
- /url: "#/compare"
- link "Ask":
- /url: "#/ask"
- link "Settings":
- /url: "#/settings"
… 160 more changed line(s)
```

4 more text change(s) in `summary.json` (`text`).
