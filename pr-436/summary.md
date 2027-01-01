## Visual check

46 shots (11 scenes) compared: **9 changed** in 2 scene(s), 0 new, 0 removed, 37 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `assumptions-german` | changed 3 of 3 | desktop: size 1360×4517 → 1360×4851, 667564 px, area 1360×3590 at 0,1261 (74% of the shot), in `div.assumptions-sections`<br>medium: size 880×1847 → 880×2259, 382479 px, area 880×861 at 0,1398 (38.1% of the shot), in `div.assumptions-sections`<br>phone: size 390×1965 → 390×2437, 195959 px, area 390×961 at 0,1476 (39.4% of the shot), in `div.assumptions-sections` |
| `assumptions` | changed 6 of 6 | desktop: size 1360×4513 → 1360×4827, 607588–623139 px, area 1360×3566 at 0,1261 (73.9% of the shot), in `div.assumptions-sections`<br>medium: size 880×1847 → 880×2239, 341066–363630 px, area 880×841 at 0,1398 (37.6% of the shot), in `div.assumptions-sections`<br>phone: size 390×1965 → 390×2417, 177115–187604 px, area 390×941 at 0,1476 (38.9% of the shot), in `div.assumptions-sections` |

**Text changes**

`assumptions-german`:

```diff
+ group "Zweites Darlehen":
+ text: Zweites Darlehen
+ paragraph: Ein zweiter Teil der Finanzierung zu eigenen Konditionen, etwa ein KfW-, Bauspar- oder Familiendarlehen. E…
+ text: Betrag, Euro
+ textbox "Betrag, Euro"
+ text: Sollzins, Prozent
+ textbox "Sollzins, Prozent": "2"
+ text: Laufzeit, Jahre
+ textbox "Laufzeit, Jahre": "20"
+ text: Bezeichnung (optional)
+ textbox "Bezeichnung (optional)"
```

`assumptions`:

```diff
+ group "Second loan":
+ text: Second loan
+ paragraph: A second part of the financing at its own terms, such as a KfW, building society or family loan. It is tak…
+ text: Amount, euro
+ textbox "Amount, euro"
+ text: Interest rate, percent
+ textbox "Interest rate, percent": "2"
+ text: Term, years
+ textbox "Term, years": "20"
+ text: Label (optional)
+ textbox "Label (optional)"
```
