## Visual check

69 shots (23 scenes) compared: **3 changed** in 1 scene(s), 15 new, 0 removed, 51 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `assumptions-german` | new 3 of 3 |  |
| `assumptions` | new 3 of 3 |  |
| `settings-desk-card` | new 3 of 3 |  |
| `settings-german` | new 3 of 3 |  |
| `settings` | new 3 of 3 |  |
| `toast-saved` | changed 3 of 3 | desktop: size 1360×1023 → 1360×1343, 506896 px, area 1360×1250 at 0,93 (93.1% of the shot), in `div.settings`<br>medium: size 880×954 → 880×1336, 411578 px, area 880×1336 at 0,0 (100% of the shot), in `div.settings-cards`<br>phone: size 390×1147 → 390×1641, 255002 px, area 390×1623 at 0,18 (98.9% of the shot), in `div.settings`<br>axe `page-has-heading-one` fixed (1 nodes) |

**Text changes**

`toast-saved` (desktop light):

```diff
- link "Annahmen":
+ navigation "Abschnitte":
+ link "Sprachmodell":
+ /url: "#/settings/model"
+ link "Aus anderen Werkzeugen nutzen":
+ /url: "#/settings/tools"
+ link "Diese Übersicht":
+ /url: "#/settings/desk"
+ link "Zinsen, Eigenkapital und Kosten stehen unter Annahmen.":
- button "Sperren"
- paragraph: Auswertung, Chat & MCP für Agenten
- heading "KI & Agenten" [level=2]
… 21 more changed line(s)
```

`toast-saved` (medium light, phone light):

```diff
+ heading "Einstellungen" [level=1]
- button "Sperren"
- paragraph: Auswertung, Chat & MCP für Agenten
- heading "KI & Agenten" [level=2]
+ heading "Sprachmodell" [level=2]
+ group "Ausgehen von":
- heading "Sprache" [level=3]
- group "Sprache":
- button "English"
- button "Deutsch" [pressed]
- heading "Model Context Protocol (MCP)" [level=3]
+ heading "Aus anderen Werkzeugen nutzen" [level=2]
… 12 more changed line(s)
```
