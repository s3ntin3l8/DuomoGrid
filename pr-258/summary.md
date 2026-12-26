## Visual check

150 shots (51 scenes) compared: **6 changed** in 5 scene(s), 3 new, 0 removed, 141 identical.

> **Health gate: 8 shot(s) with new findings** (0 new console error(s), 8 new or increased serious/critical axe rule(s)): `map-placing.desktop.light.png`, `map-placing.medium.light.png`, `shortlist-everything.desktop.light.png`, `shortlist-everything.medium.light.png`, `shortlist-everything.phone.light.png`, `shortlist-picks.desktop.light.png`, `shortlist-picks.medium.light.png`, `shortlist-picks.phone.light.png`. `--fail-on-health` fails on these.

| Scene | Result | Where and what |
| --- | --- | --- |
| `listing-tab-visit-checklist` | changed 1 of 3 | phone: 4927 px, area 358×44 at 16,717 (0.9% of the shot), in `div.ui-tabs-bar` |
| `listing-tab-visit-events` | changed 1 of 3 | phone: 4939 px, area 358×44 at 16,717 (1.8% of the shot), in `div.ui-tabs-bar` |
| `map-placing` | new 3 of 3 | axe `label-content-name-mismatch` (serious): 0 → 1 nodes (desktop light, medium light) |
| `shortlist-everything` | changed 1 of 3 | phone: size 390×1933 → 390×1953, 10856 px, area 390×176 at 0,1777 (9% of the shot), in `div#root`<br>axe `label-content-name-mismatch` (serious): 0 → 1 nodes |
| `shortlist-filtered-empty` | changed 2 of 3 | desktop: 192 px, area 28×28 at 917,510 (0.1% of the shot), in `div.map-stage in tabpanel "Passed 0"`<br>medium: 192 px, area 28×28 at 654,463 (0.1% of the shot), in `div.map-stage in tabpanel "Passed 0"` |
| `shortlist-picks` | changed 1 of 3 | phone: size 390×2049 → 390×2069, 10856 px, area 390×292 at 0,1777 (14.1% of the shot), in `div#root`<br>axe `label-content-name-mismatch` (serious): 0 → 1 nodes |

**Text changes**

`shortlist-everything`:

```diff
+ button "Place Top floor flat in need of work on the map": Place on map
```

`shortlist-filtered-empty`:

```diff
- button "Furnished two-room flat to rent. €940 · €16.21 / m² · rent": R
```

`shortlist-picks`:

```diff
+ button "Place Top floor flat in need of work on the map": Place on map
```
