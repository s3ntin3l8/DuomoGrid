## Visual check

24 shots (5 scenes) compared: **12 changed** in 3 scene(s), 0 new, 0 removed, 12 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `settings-desk-card` | changed 3 of 3 | desktop: size 1360×3781 → 1360×3850, 118193 px, area 1360×516 at 0,3334 (13.4% of the shot), in `div.frame-body`<br>medium: size 880×3774 → 880×3843, 85075 px, area 880×516 at 0,3327 (13.4% of the shot), in `div.frame-body`<br>phone: size 390×4760 → 390×4901, 76636 px, area 390×844 at 0,4057 (17.2% of the shot), in `div.settings` |
| `settings-german` | changed 3 of 3 | desktop: size 1360×4077 → 1360×4198, 194049 px, area 1360×672 at 0,3526 (16% of the shot), in `div.settings`<br>medium: size 880×4070 → 880×4191, 135973 px, area 880×672 at 0,3519 (16% of the shot), in `section#settings-phone-and-browser`<br>phone: size 390×4893 → 390×5034, 81385 px, area 390×844 at 0,4190 (16.8% of the shot), in `div.settings` |
| `settings` | changed 6 of 6 | desktop: size 1360×3781 → 1360×3850, 114917–118193 px, area 1360×516 at 0,3334 (13.4% of the shot), in `div.frame-body`<br>medium: size 880×3774 → 880×3843, 81798–85075 px, area 880×516 at 0,3327 (13.4% of the shot), in `div.frame-body`<br>phone: size 390×4760 → 390×4901, 73754–76636 px, area 390×844 at 0,4057 (17.2% of the shot), in `div.settings` |

**Text changes**

`settings-desk-card`:

```diff
+ strong: Export
+ paragraph: All saved listings as a file. It holds private data, such as your notes.
+ group "Export":
+ button "CSV"
+ button "JSON"
```

`settings-german`:

```diff
+ strong: Export
+ paragraph: Alle gespeicherten Angebote als Datei. Sie enthält private Daten, etwa deine Notizen.
+ group "Export":
+ button "CSV"
+ button "JSON"
```

`settings`:

```diff
+ strong: Export
+ paragraph: All saved listings as a file. It holds private data, such as your notes.
+ group "Export":
+ button "CSV"
+ button "JSON"
```
