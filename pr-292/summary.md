## Visual check

253 shots (77 scenes) compared: **18 changed** in 9 scene(s), 15 new, 0 removed, 220 identical.

> **Health gate: 9 shot(s) with new findings** (9 new console error(s), 0 new or increased serious/critical axe rule(s)): `assumptions-failed.desktop.light.png`, `assumptions-failed.medium.light.png`, `assumptions-failed.phone.light.png`, `listing-failed.desktop.light.png`, `listing-failed.medium.light.png`, `listing-failed.phone.light.png`, `shortlist-failed.desktop.light.png`, `shortlist-failed.medium.light.png`, `shortlist-failed.phone.light.png`. `--fail-on-health` fails on these.

| Scene | Result | Where and what |
| --- | --- | --- |
| `assistant-configured` | changed 1 of 3 | desktop: 29624 px, area 640×436 at 28,209 (20.5% of the shot), in `section.panel` |
| `assumptions-failed` | new 3 of 3 | new console error: `Failed to load resource: the server responded with a status of 500 (Internal Server Error)` |
| `assumptions-loading` | new 3 of 3 |  |
| `compare-loading` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-estimate-calculation` | changed 3 of 3 | desktop: size 1360×2922 → 1360×3020, 138949 px, area 1360×190 at 0,2830 (6.3% of the shot), in `group in tabpanel "Value"`<br>medium: size 880×2853 → 880×2951, 91511 px, area 880×190 at 0,2761 (6.4% of the shot), in `group in tabpanel "Value"`<br>phone: size 390×3183 → 390×3281, 53118 px, area 390×298 at 0,2983 (9.1% of the shot), in `group in tabpanel "Value"` |
| `listing-estimate-form` | changed 3 of 3 | desktop: size 1360×4160 → 1360×4258, 138953 px, area 1360×190 at 0,4068 (4.5% of the shot), in `div.frame-body`<br>medium: size 880×4091 → 880×4189, 99844 px, area 880×2843 at 0,1346 (67.9% of the shot), in `div.frame-body`<br>phone: size 390×4357 → 390×4455, 53127 px, area 390×298 at 0,4157 (6.7% of the shot), in `div#root` |
| `listing-failed` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes<br>new console error: `Failed to load resource: the server responded with a status of 500 (Internal Server Error)` |
| `listing-loading` | changed 2 of 3 | desktop: size 1360×1000 → 1360×1093, 120495 px, area 1360×93 at 0,1000 (8.5% of the shot), in `div.frame-body`<br>phone: size 390×844 → 390×1176, 123047 px, area 390×332 at 0,844 (28.2% of the shot), in `status (div.detail)` |
| `listing-tab-value` | changed 3 of 3 | desktop: size 1360×2315 → 1360×2413, 138943 px, area 1360×190 at 0,2223 (7.9% of the shot), in `group in tabpanel "Value"`<br>medium: size 880×2246 → 880×2344, 91506 px, area 880×190 at 0,2154 (8.1% of the shot), in `group in tabpanel "Value"`<br>phone: size 390×2432 → 390×2530, 44223 px, area 390×298 at 0,2232 (11.8% of the shot), in `group in tabpanel "Value"` |
| `settings-desk-card` | changed 2 of 3 | desktop: 4465 px, area 166×641 at 41,1127 (2.1% of the shot), in `navigation "Sections" (nav.settings-nav)`<br>medium: 10336 px, area 76×1871 at 8,1185 (4.4% of the shot), in `banner (header.desk-bar)` |
| `settings-place-point` | changed 1 of 3 | desktop: 4472 px, area 166×648 at 41,1874 (1.9% of the shot), in `navigation "Sections" (nav.settings-nav)` |
| `settings-places` | changed 1 of 3 | desktop: 4260 px, area 166×1103 at 41,1419 (3.7% of the shot), in `navigation "Sections" (nav.settings-nav)` |
| `settings-rent-indexes` | changed 2 of 3 | desktop: 4260 px, area 166×1623 at 41,1392 (5.4% of the shot), in `navigation "Sections" (nav.settings-nav)`<br>medium: 9454 px, area 76×1343 at 8,2156 (3.2% of the shot), in `banner (header.desk-bar)` |
| `shortlist-failed` | new 3 of 3 | new console error: `Failed to load resource: the server responded with a status of 500 (Internal Server Error)` |

**Text changes**

`assistant-configured`:

```diff
- 'button "This listing: Detached house with garden"'
- button "All saved listings" [pressed]
- button "Compare my top saved buy listings on monthly cost and score."
- button "Which saved listing has the best 10-year buy-vs-rent net wealth?"
- button "Which open listings are missing an energy certificate or condo fee?"
+ 'button "This listing: Detached house with garden" [pressed]'
+ button "All saved listings"
+ button "What if I negotiate 10% off the asking price?"
+ button "Summarize the main risks and missing facts for this listing."
+ button "What happens to the monthly payment if interest rates are 4.2%?"
+ button "Draft polite German questions for the Makler covering the gaps."
- /placeholder: Ask across your saved listings…
… 1 more changed line(s)
```

`listing-estimate-calculation`:

```diff
- paragraph: The land value could not be loaded. The listing itself is unchanged.
+ alert:
+ paragraph:
+ strong: The land value could not be loaded. The listing itself is unchanged.
+ paragraph: Tried 09:00
+ button "Try again"
```

`listing-estimate-form`:

```diff
- paragraph: The land value could not be loaded. The listing itself is unchanged.
+ alert:
+ paragraph:
+ strong: The land value could not be loaded. The listing itself is unchanged.
+ paragraph: Tried 09:00
+ button "Try again"
```

`listing-tab-value`:

```diff
- paragraph: The land value could not be loaded. The listing itself is unchanged.
+ alert:
+ paragraph:
+ strong: The land value could not be loaded. The listing itself is unchanged.
+ paragraph: Tried 09:00
+ button "Try again"
```
