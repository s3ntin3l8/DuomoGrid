## Visual check

177 shots (54 scenes) compared: **20 changed** in 7 scene(s), 3 new, 0 removed, 154 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `listing-tab-visit-checklist` | changed 1 of 3 | phone: 4927 px, area 358×44 at 16,717 (0.9% of the shot), in `div.ui-tabs-bar` |
| `listing-tab-visit-events` | changed 1 of 3 | phone: 4939 px, area 358×44 at 16,717 (1.8% of the shot), in `div.ui-tabs-bar` |
| `settings-calendar` | new 3 of 3 |  |
| `settings-desk-card` | changed 3 of 3 | desktop: size 1360×1914 → 1360×2150, 431071 px, area 1360×2042 at 0,108 (95% of the shot), in `div.settings-cards`<br>medium: size 880×1907 → 880×2143, 323594 px, area 880×2024 at 0,119 (94.4% of the shot), in `div.settings-cards`<br>phone: size 390×2343 → 390×2619, 206843 px, area 390×2456 at 0,163 (93.8% of the shot), in `div.settings` |
| `settings-german` | changed 3 of 3 | desktop: size 1360×2026 → 1360×2282, 478776 px, area 1360×2174 at 0,108 (95.3% of the shot), in `div.settings-cards`<br>medium: size 880×2019 → 880×2275, 352245 px, area 880×2106 at 0,169 (92.6% of the shot), in `div.settings-cards`<br>phone: size 390×2396 → 390×2692, 225661 px, area 390×2529 at 0,163 (93.9% of the shot), in `div.settings` |
| `settings-people` | changed 3 of 3 | desktop: size 1360×1914 → 1360×2150, 431046 px, area 1360×1974 at 0,176 (91.8% of the shot), in `div.settings-cards`<br>medium: size 880×1907 → 880×2143, 323803 px, area 880×1974 at 0,169 (92.1% of the shot), in `div.settings-cards`<br>phone: size 390×2343 → 390×2619, 206843 px, area 390×2456 at 0,163 (93.8% of the shot), in `div.settings` |
| `settings` | changed 6 of 6 | desktop: size 1360×1914 → 1360×2150, 417772–431215 px, area 1360×2042 at 0,108 (95% of the shot), in `div.settings-cards`<br>medium: size 880×1907 → 880×2143, 301757–315200 px, area 880×1974 at 0,169 (92.1% of the shot), in `div.settings-cards`<br>phone: size 390×2343 → 390×2619, 195824–200476 px, area 390×2456 at 0,163 (93.8% of the shot), in `div.settings` |
| `toast-saved` | changed 3 of 3 | desktop: size 1360×2026 → 1360×2282, 478726 px, area 1360×2106 at 0,176 (92.3% of the shot), in `div.settings-cards`<br>medium: size 880×2019 → 880×2275, 361160 px, area 880×2106 at 0,169 (92.6% of the shot), in `div.settings-cards`<br>phone: size 390×2396 → 390×2692, 230656 px, area 390×2529 at 0,163 (93.9% of the shot), in `div.settings` |

**Text changes**

`settings-desk-card` (desktop light):

```diff
+ link "Calendar":
+ /url: "#/settings/calendar"
+ heading "Calendar" [level=2]
+ paragraph: One feed with every viewing and deadline. Subscribe to it once on each phone.
+ strong: Calendar feed is off
+ paragraph: Anyone with the address can read the dates and addresses of your viewings.
+ button "Create the address"
```

`settings-desk-card` (medium light, phone light):

```diff
+ heading "Calendar" [level=2]
+ paragraph: One feed with every viewing and deadline. Subscribe to it once on each phone.
+ strong: Calendar feed is off
+ paragraph: Anyone with the address can read the dates and addresses of your viewings.
+ button "Create the address"
```

`settings-german` (desktop light):

```diff
+ link "Kalender":
+ /url: "#/settings/calendar"
+ heading "Kalender" [level=2]
+ paragraph: Ein Kalender-Abo mit allen Besichtigungen und Fristen. Auf jedem Telefon einmal abonnieren.
+ strong: Kalender-Abo ist aus
+ paragraph: Wer die Adresse kennt, kann Termine und Anschriften der Besichtigungen lesen.
+ button "Adresse erstellen"
```

`settings-german` (medium light, phone light):

```diff
+ heading "Kalender" [level=2]
+ paragraph: Ein Kalender-Abo mit allen Besichtigungen und Fristen. Auf jedem Telefon einmal abonnieren.
+ strong: Kalender-Abo ist aus
+ paragraph: Wer die Adresse kennt, kann Termine und Anschriften der Besichtigungen lesen.
+ button "Adresse erstellen"
```

`settings-people` (desktop light):

```diff
+ link "Calendar":
+ /url: "#/settings/calendar"
+ heading "Calendar" [level=2]
+ paragraph: One feed with every viewing and deadline. Subscribe to it once on each phone.
+ strong: Calendar feed is off
+ paragraph: Anyone with the address can read the dates and addresses of your viewings.
+ button "Create the address"
```

`settings-people` (medium light, phone light):

```diff
+ heading "Calendar" [level=2]
+ paragraph: One feed with every viewing and deadline. Subscribe to it once on each phone.
+ strong: Calendar feed is off
+ paragraph: Anyone with the address can read the dates and addresses of your viewings.
+ button "Create the address"
```

`settings` (desktop dark, desktop light):

```diff
+ link "Calendar":
+ /url: "#/settings/calendar"
+ heading "Calendar" [level=2]
+ paragraph: One feed with every viewing and deadline. Subscribe to it once on each phone.
+ strong: Calendar feed is off
+ paragraph: Anyone with the address can read the dates and addresses of your viewings.
+ button "Create the address"
```

`settings` (medium dark, medium light, phone dark, phone light):

```diff
+ heading "Calendar" [level=2]
+ paragraph: One feed with every viewing and deadline. Subscribe to it once on each phone.
+ strong: Calendar feed is off
+ paragraph: Anyone with the address can read the dates and addresses of your viewings.
+ button "Create the address"
```

2 more text change(s) in `summary.json` (`text`).
