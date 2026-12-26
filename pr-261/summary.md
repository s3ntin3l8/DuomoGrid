## Visual check

114 shots (39 scenes) compared: **23 changed** in 9 scene(s), 6 new, 0 removed, 85 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `listing-tab-visit-events` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-tab-visit` | changed 3 of 3 | desktop: size 1360×1284 → 1360×1707, 619829 px, area 1360×924 at 0,783 (54.1% of the shot), in `section.block in tabpanel "Visit"`<br>medium: size 880×1215 → 880×1714, 474758 px, area 880×1000 at 0,714 (58.3% of the shot), in `section.block in tabpanel "Visit"`<br>phone: size 390×1277 → 390×1948, 281459 px, area 390×1284 at 0,664 (65.9% of the shot), in `section.block in tabpanel "Visit"` |
| `map-chosen` | changed 1 of 1 | phone: 562 px, area 129×44 at 216,118 (1.7% of the shot), in `link "Upcoming · 3" (a.sl-upcoming)` |
| `map` | changed 3 of 3 | desktop: 4217 px, area 336×44 at 1008,77 (1.1% of the shot), in `group "Offer" (div.sl-offers)`<br>medium: 67392 px, area 796×761 at 84,58 (76.5% of the shot), in `list (ul.sl-rows) in tabpanel "Open 4"`<br>phone: 562 px, area 129×44 at 216,118 (1.7% of the shot), in `link "Upcoming · 3" (a.sl-upcoming)` |
| `shortlist-chosen` | changed 2 of 2 | desktop: 4217 px, area 336×44 at 1008,77 (1.1% of the shot), in `group "Offer" (div.sl-offers)`<br>medium: 60551 px, area 796×761 at 84,58 (76.5% of the shot), in `list (ul.sl-rows) in tabpanel "Open 4"` |
| `shortlist-empty` | changed 2 of 3 | desktop: 4217 px, area 336×44 at 1008,77 (1.1% of the shot), in `group "Offer" (div.sl-offers)`<br>medium: 37727 px, area 796×653 at 84,58 (65.6% of the shot), in `div.sl-empty in tabpanel "Open 0"` |
| `shortlist-everything` | changed 3 of 3 | desktop: 4696 px, area 1141×443 at 203,77 (37.2% of the shot), in `group "Offer" (div.sl-offers)`<br>medium: size 880×1289 → 880×1349, 128428 px, area 880×1299 at 0,50 (96.3% of the shot), in `list (ul.sl-rows) in tabpanel "Everything 7"`<br>phone: 1041 px, area 142×595 at 203,118 (13.8% of the shot), in `link "Upcoming · 3" (a.sl-upcoming)` |
| `shortlist-filtered-empty` | changed 3 of 3 | desktop: 4980 px, area 337×44 at 1007,77 (1.1% of the shot), in `link "Upcoming · 3" (a.sl-upcoming)`<br>medium: 12848 px, area 796×433 at 84,58 (43.5% of the shot), in `div.ui-tabs-bar`<br>phone: 562 px, area 129×44 at 216,118 (1.7% of the shot), in `link "Upcoming · 3" (a.sl-upcoming)` |
| `shortlist-picks` | changed 3 of 3 | desktop: 4696 px, area 1141×443 at 203,77 (37.2% of the shot), in `group "Offer" (div.sl-offers)`<br>medium: size 880×1289 → 880×1349, 118380 px, area 880×1291 at 0,58 (95.7% of the shot), in `list (ul.sl-rows) in tabpanel "Everything 7"`<br>phone: 794 px, area 129×244 at 216,118 (4.8% of the shot), in `link "Upcoming · 3" (a.sl-upcoming)` |
| `shortlist` | changed 3 of 3 | desktop: 4217 px, area 336×44 at 1008,77 (1.1% of the shot), in `group "Offer" (div.sl-offers)`<br>medium: 67392 px, area 796×761 at 84,58 (76.5% of the shot), in `list (ul.sl-rows) in tabpanel "Open 4"`<br>phone: 562 px, area 129×44 at 216,118 (1.6% of the shot), in `link "Upcoming · 3" (a.sl-upcoming)` |
| `upcoming` | new 3 of 3 |  |

**Text changes**

`listing-tab-visit`:

```diff
+ heading "Viewings and deadlines" [level=3]
+ paragraph: Nothing planned yet.
+ heading "Add an entry" [level=4]
+ text: Kind
+ combobox "Kind":
+ option "Viewing" [selected]
+ option "Deadline"
+ option "Event"
+ text: Date
+ textbox "Date"
+ text: Time (optional)
+ textbox "Time (optional)"
… 6 more changed line(s)
```

`map-chosen`:

```diff
+ link "Upcoming · 3":
+ /url: "#/upcoming"
```

`map`:

```diff
+ link "Upcoming · 3":
+ /url: "#/upcoming"
```

`shortlist-chosen`:

```diff
+ link "Upcoming · 3":
+ /url: "#/upcoming"
```

`shortlist-empty`:

```diff
+ link "Upcoming · 3":
+ /url: "#/upcoming"
```

`shortlist-everything`:

```diff
+ link "Upcoming · 3":
+ /url: "#/upcoming"
- text: Göggingen, Augsburg · Apartment · 82 m² · 3 rooms €365,000 · €1,713 a month €4,451 / m² Viewing Fri 2 Oct, 14:3…
+ text: Göggingen, Augsburg · Apartment · 82 m² · 3 rooms €365,000 · €1,713 a month €4,451 / m² Viewing Fri 14:30 80 , …
- text: Lechhausen, Augsburg · Apartment · 61 m² · 2 rooms €298,000 · €1,272 a month €4,885 / m² · −9% · 2 cuts Deadlin…
+ text: Lechhausen, Augsburg · Apartment · 61 m² · 2 rooms €298,000 · €1,272 a month €4,885 / m² · −9% · 2 cuts Deadlin…
```

`shortlist-filtered-empty`:

```diff
+ link "Upcoming · 3":
+ /url: "#/upcoming"
```

`shortlist-picks`:

```diff
+ link "Upcoming · 3":
+ /url: "#/upcoming"
- text: Göggingen, Augsburg · Apartment · 82 m² · 3 rooms €365,000 · €1,713 a month €4,451 / m² Viewing Fri 2 Oct, 14:3…
+ text: Göggingen, Augsburg · Apartment · 82 m² · 3 rooms €365,000 · €1,713 a month €4,451 / m² Viewing Fri 14:30 80 , …
- text: Lechhausen, Augsburg · Apartment · 61 m² · 2 rooms €298,000 · €1,272 a month €4,885 / m² · −9% · 2 cuts Deadlin…
+ text: Lechhausen, Augsburg · Apartment · 61 m² · 2 rooms €298,000 · €1,272 a month €4,885 / m² · −9% · 2 cuts Deadlin…
```

1 more text change(s) in `summary.json` (`text`).
