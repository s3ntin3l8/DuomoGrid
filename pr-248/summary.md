## Visual check

78 shots (27 scenes) compared: **5 changed** in 2 scene(s), 57 new, 0 removed, 16 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `assistant-configured` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `assistant` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `compare` | new 3 of 3 | axe `empty-table-header` (minor): 0 → 1 nodes<br>axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-apartment` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-german` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-house` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-multi` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-plot` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-remove-confirm` | new 3 of 3 |  |
| `listing-rent` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-unknown` | changed 2 of 3 | desktop: size 1360×1030 → 1360×1000, 65139 px, area 1360×961 at 0,69 (93.3% of the shot)<br>medium: size 880×961 → 880×900, 77422 px, area 880×961 at 0,0 (100% of the shot)<br>axe `page-has-heading-one` (moderate): 0 → 1 nodes (desktop light, medium light) |
| `map-chosen` | new 1 of 1 |  |
| `map` | changed 3 of 3 | desktop: size 1360×1087 → 1360×1000, 177770 px, area 1360×1018 at 0,69 (93.7% of the shot)<br>medium: size 880×1048 → 880×900, 185733 px, area 880×1048 at 0,0 (100% of the shot)<br>phone: size 390×1083 → 390×844, 112749 px, area 390×1062 at 0,21 (98.1% of the shot)<br>axe `page-has-heading-one` fixed (1 nodes) (phone light) |
| `settings-german` | new 3 of 3 |  |
| `settings` | new 3 of 3 |  |
| `shortlist-chosen` | new 2 of 2 |  |
| `shortlist-empty` | new 3 of 3 |  |
| `shortlist-everything` | new 3 of 3 |  |
| `shortlist-filtered-empty` | new 3 of 3 |  |
| `shortlist-picks` | new 3 of 3 |  |
| `shortlist` | new 3 of 3 |  |
| `toast-saved` | new 3 of 3 |  |

**Text changes**

`listing-unknown`:

```diff
- complementary:
- heading "Shortlist" [level=1]
- link "Map":
- /url: "#/map"
- paragraph: 7 saved
- group "Offer":
- button "All" [pressed]
- button "Buy"
- button "Rent"
- button "Any status" [pressed]
- button "Open"
- button "Viewing"
… 30 more changed line(s)
```

`map` (desktop light, medium light):

```diff
- complementary:
+ main:
- link "Map":
- /url: "#/map"
+ tablist "Status":
+ tab "Open 4" [selected]
+ tab "Visit planned 1"
+ tab "Offer made 1"
+ tab "Passed 1"
+ tab "Everything 7"
- button "Any status" [pressed]
- button "Open"
… 61 more changed line(s)
```

`map` (phone light):

```diff
- paragraph: "Click a pin for the price, the area and the score, then open the listing from there. Drag a pin to correc…
- paragraph: Basemap tiles are requested from OpenFreeMap for the area in view. The listings themselves stay on this ma…
+ heading "Shortlist" [level=1]
+ paragraph: 7 saved
+ tablist "Status":
+ tab "Open 4" [selected]
+ tab "Visit planned 1"
+ tab "Offer made 1"
+ tab "Passed 1"
+ tab "Everything 7"
+ group "Offer":
+ button "All" [pressed]
… 14 more changed line(s)
```
