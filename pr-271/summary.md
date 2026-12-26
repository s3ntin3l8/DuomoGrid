## Visual check

177 shots (54 scenes) compared: **21 changed** in 6 scene(s), 0 new, 0 removed, 156 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `settings-desk-card` | changed 3 of 3 | desktop: size 1360×1914 → 1360×2035, 168668 px, area 1360×1927 at 0,108 (94.7% of the shot), in `div.settings`<br>medium: size 880×1907 → 880×2028, 117649 px, area 880×1909 at 0,119 (94.1% of the shot), in `div.frame-body`<br>phone: size 390×2343 → 390×2536, 78581 px, area 390×289 at 0,2247 (11.4% of the shot), in `section#settings-desk` |
| `settings-german` | changed 3 of 3 | desktop: size 1360×2026 → 1360×2167, 193231 px, area 1360×197 at 0,1970 (9.1% of the shot), in `div.settings`<br>medium: size 880×2019 → 880×2160, 125549 px, area 880×197 at 0,1963 (9.1% of the shot), in `section#settings-desk`<br>phone: size 390×2396 → 390×2609, 84650 px, area 390×309 at 0,2300 (11.8% of the shot), in `section#settings-desk` |
| `settings-people` | changed 3 of 3 | desktop: size 1360×1914 → 1360×2035, 168737 px, area 1360×1088 at 0,947 (53.5% of the shot), in `div.settings`<br>medium: size 880×1907 → 880×2028, 112186 px, area 880×1021 at 0,1007 (50.3% of the shot), in `div.frame-body`<br>phone: size 390×2343 → 390×2536, 78581 px, area 390×289 at 0,2247 (11.4% of the shot), in `section#settings-desk` |
| `settings` | changed 6 of 6 | desktop: size 1360×1914 → 1360×2035, 160970–166226 px, area 1360×177 at 0,1858 (8.7% of the shot), in `div.settings`<br>medium: size 880×1907 → 880×2028, 102875–108147 px, area 880×177 at 0,1851 (8.7% of the shot), in `div.frame-body` / `section#settings-desk`<br>phone: size 390×2343 → 390×2536, 74914–78200 px, area 390×289 at 0,2247 (11.4% of the shot), in `main (main.main)` / `section#settings-desk` |
| `shortlist-german-numbers` | changed 3 of 3 | desktop: 4684 px, area 272×427 at 141,196 (8.5% of the shot), in `list (ul.sl-rows) in tabpanel "Open 4"`<br>medium: 3734 px, area 152×627 at 225,273 (12% of the shot), in `list (ul.sl-rows) in tabpanel "Open 4"`<br>phone: size 390×1023 → 390×1043, 18875 px, area 390×770 at 0,273 (73.8% of the shot), in `list (ul.sl-rows) in tabpanel "Open 4"` |
| `toast-saved` | changed 3 of 3 | desktop: size 1360×2026 → 1360×2167, 198317 px, area 1360×1180 at 0,987 (54.5% of the shot), in `div.settings`<br>medium: size 880×2019 → 880×2160, 136880 px, area 880×1113 at 0,1047 (51.5% of the shot), in `section#settings-desk`<br>phone: size 390×2396 → 390×2609, 89087 px, area 390×339 at 0,2270 (13% of the shot), in `section#settings-desk` |

**Text changes**

`settings-desk-card`:

```diff
+ strong: Numbers and dates
+ paragraph: How figures are written on this device. Listing text stays as published.
+ group "Numbers and dates":
+ button "€289,000 · 3.6% · 14 Dec 2026" [pressed]
+ button "289.000 € · 3,6 % · 14.12.2026"
```

`settings-german`:

```diff
+ strong: Zahlen und Datum
+ paragraph: Wie Zahlen auf diesem Gerät geschrieben werden. Anzeigentexte bleiben wie veröffentlicht.
+ group "Zahlen und Datum":
+ button "€289,000 · 3.6% · 14 Dec 2026" [pressed]
+ button "289.000 € · 3,6 % · 14.12.2026"
```

`settings-people`:

```diff
+ strong: Numbers and dates
+ paragraph: How figures are written on this device. Listing text stays as published.
+ group "Numbers and dates":
+ button "€289,000 · 3.6% · 14 Dec 2026" [pressed]
+ button "289.000 € · 3,6 % · 14.12.2026"
```

`settings`:

```diff
+ strong: Numbers and dates
+ paragraph: How figures are written on this device. Listing text stays as published.
+ group "Numbers and dates":
+ button "€289,000 · 3.6% · 14 Dec 2026" [pressed]
+ button "289.000 € · 3,6 % · 14.12.2026"
```

`shortlist-german-numbers` (desktop light, medium light):

```diff
- text: Königsbrunn · House · 142 m² · 5 rooms €649,000 · €3,041 a month no change in 10 days €4,570 / m² 70 , worth a …
+ text: Königsbrunn · House · 142 m² · 5 rooms 649.000 € · 3.041 € a month no change in 10 days 4.570 € / m² 70 , worth…
- text: Oberhausen, Augsburg · Multi-family · 296 m² · 12 rooms €1,150,000 · €6,167 a month no change in 3 days €3,885 …
+ text: Oberhausen, Augsburg · Multi-family · 296 m² · 12 rooms 1.150.000 € · 6.167 € a month no change in 3 days 3.885…
- text: Innenstadt, Augsburg · Apartment · 58 m² · 2 rooms €940 cold · €1,180 warm no change in 8 days €16.21 / m² Rent
+ text: Innenstadt, Augsburg · Apartment · 58 m² · 2 rooms 940 € cold · 1.180 € warm no change in 8 days 16,21 € / m² R…
- text: Gersthofen · Plot · 452 m² land €238,000 no change in 6 days Not scored
+ text: Gersthofen · Plot · 452 m² land 238.000 € no change in 6 days Not scored
- button "Detached house with garden. €649,000 · €4,570 / m² · score 70": "70"
- button "Apartment building with four units. €1,150,000 · €3,885 / m² · score 59": "59"
- button "Furnished two-room flat to rent. €940 · €16.21 / m² · rent": R
- button "Building plot in the new development. €238,000 · not scored": –
… 4 more changed line(s)
```

`shortlist-german-numbers` (phone light):

```diff
- text: Königsbrunn · House · 142 m² · 5 rooms €649,000 · €3,041 a month no change in 10 days €4,570 / m² 70 , worth a …
+ text: Königsbrunn · House · 142 m² · 5 rooms 649.000 € · 3.041 € a month no change in 10 days 4.570 € / m² 70 , worth…
- text: Oberhausen, Augsburg · Multi-family · 296 m² · 12 rooms €1,150,000 · €6,167 a month no change in 3 days €3,885 …
+ text: Oberhausen, Augsburg · Multi-family · 296 m² · 12 rooms 1.150.000 € · 6.167 € a month no change in 3 days 3.885…
- text: Innenstadt, Augsburg · Apartment · 58 m² · 2 rooms €940 cold · €1,180 warm no change in 8 days €16.21 / m² Rent
+ text: Innenstadt, Augsburg · Apartment · 58 m² · 2 rooms 940 € cold · 1.180 € warm no change in 8 days 16,21 € / m² R…
- text: Gersthofen · Plot · 452 m² land €238,000 no change in 6 days Not scored
+ text: Gersthofen · Plot · 452 m² land 238.000 € no change in 6 days Not scored
```

`toast-saved`:

```diff
+ strong: Zahlen und Datum
+ paragraph: Wie Zahlen auf diesem Gerät geschrieben werden. Anzeigentexte bleiben wie veröffentlicht.
+ group "Zahlen und Datum":
+ button "€289,000 · 3.6% · 14 Dec 2026" [pressed]
+ button "289.000 € · 3,6 % · 14.12.2026"
```
