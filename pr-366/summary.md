## Visual check

33 shots (8 scenes) compared: **21 changed** in 6 scene(s), 0 new, 0 removed, 12 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `assumptions-building` | changed 3 of 3 | desktop: size 1360×4077 → 1360×4187, 340240 px, area 1360×4020 at 0,167 (96% of the shot), in `div.assumptions-sections`<br>medium: size 880×1553 → 880×1663, 140072 px, area 880×949 at 0,714 (57.1% of the shot), in `div.assumptions-sections`<br>phone: size 390×1651 → 390×1781, 81097 px, area 390×1049 at 0,732 (58.9% of the shot), in `div.assumptions-sections` |
| `assumptions-german` | changed 3 of 3 | desktop: size 1360×4081 → 1360×4191, 364948 px, area 1360×4024 at 0,167 (96% of the shot), in `div.assumptions-sections`<br>medium: size 880×1313 → 880×1423, 124950 px, area 880×709 at 0,714 (49.8% of the shot), in `div.assumptions-sections`<br>phone: size 390×1371 → 390×1501, 70145 px, area 390×769 at 0,732 (51.2% of the shot), in `main (main.main)` |
| `assumptions-set-menu` | changed 3 of 3 | desktop: size 1360×4077 → 1360×4187, 347064 px, area 1360×4020 at 0,167 (96% of the shot), in `div.assumptions-sections`<br>medium: size 880×1313 → 880×1423, 124474 px, area 880×709 at 0,714 (49.8% of the shot), in `div.assumptions-sections`<br>phone: size 390×1371 → 390×1501, 69584 px, area 390×769 at 0,732 (51.2% of the shot), in `main (main.main)` |
| `assumptions-set-new` | changed 3 of 3 | desktop: size 1360×4077 → 1360×4187, 343771 px, area 1360×4020 at 0,167 (96% of the shot), in `div.assumptions-sections`<br>medium: size 880×1313 → 880×1423, 123370 px, area 880×709 at 0,714 (49.8% of the shot), in `div.assumptions-sections`<br>phone: size 390×1371 → 390×1501, 68735 px, area 390×654 at 0,847 (43.6% of the shot), in `main (main.main)` |
| `assumptions-set-use` | changed 3 of 3 | desktop: size 1360×4077 → 1360×4187, 343771 px, area 1360×4020 at 0,167 (96% of the shot), in `div.assumptions-sections`<br>medium: size 880×1313 → 880×1423, 123370 px, area 880×709 at 0,714 (49.8% of the shot), in `div.assumptions-sections`<br>phone: size 390×1371 → 390×1501, 68735 px, area 390×654 at 0,847 (43.6% of the shot), in `main (main.main)` |
| `assumptions` | changed 6 of 6 | desktop: size 1360×4077 → 1360×4187, 346171–347064 px, area 1360×4020 at 0,167 (96% of the shot), in `div.assumptions-sections`<br>medium: size 880×1313 → 880×1423, 121355–124474 px, area 880×709 at 0,714 (49.8% of the shot), in `div.assumptions-sections`<br>phone: size 390×1371 → 390×1501, 68736–69584 px, area 390×769 at 0,732 (51.2% of the shot), in `main (main.main)` |

**Text changes**

`assumptions-building` (desktop light):

```diff
- link "Financing 3.70 % · 30 years":
+ link "Financing 3.70 % · 1.82 % repayment":
- text: built in Term, years
+ text: built in Repayment in the first year, percent
+ textbox "Repayment in the first year, percent": "1.82"
+ text: Term, years
+ paragraph: "Repayment and term are one figure: changing one moves the other."
```

`assumptions-building` (medium light, phone light):

```diff
- text: built in Term, years
+ text: built in Repayment in the first year, percent
+ textbox "Repayment in the first year, percent": "1.82"
+ text: Term, years
+ paragraph: "Repayment and term are one figure: changing one moves the other."
```

`assumptions-german` (desktop light):

```diff
- link "Finanzierung 3.70 % · 30 Jahre":
+ link "Finanzierung 3.70 % · 1.82 % Tilgung":
- text: Vorgabe Laufzeit, Jahre
+ text: Vorgabe Anfängliche Tilgung, Prozent
+ textbox "Anfängliche Tilgung, Prozent": "1.82"
+ text: Laufzeit, Jahre
+ paragraph: "Tilgung und Laufzeit sind eine Größe: Wer eine ändert, verschiebt die andere."
```

`assumptions-german` (medium light, phone light):

```diff
- text: Vorgabe Laufzeit, Jahre
+ text: Vorgabe Anfängliche Tilgung, Prozent
+ textbox "Anfängliche Tilgung, Prozent": "1.82"
+ text: Laufzeit, Jahre
+ paragraph: "Tilgung und Laufzeit sind eine Größe: Wer eine ändert, verschiebt die andere."
```

`assumptions-set-menu` (desktop light):

```diff
- link "Financing 3.70 % · 30 years":
+ link "Financing 3.70 % · 1.82 % repayment":
- text: built in Term, years
+ text: built in Repayment in the first year, percent
+ textbox "Repayment in the first year, percent": "1.82"
+ text: Term, years
+ paragraph: "Repayment and term are one figure: changing one moves the other."
```

`assumptions-set-menu` (medium light, phone light):

```diff
- text: built in Term, years
+ text: built in Repayment in the first year, percent
+ textbox "Repayment in the first year, percent": "1.82"
+ text: Term, years
+ paragraph: "Repayment and term are one figure: changing one moves the other."
```

`assumptions` (desktop dark, desktop light):

```diff
- link "Financing 3.70 % · 30 years":
+ link "Financing 3.70 % · 1.82 % repayment":
- text: built in Term, years
+ text: built in Repayment in the first year, percent
+ textbox "Repayment in the first year, percent": "1.82"
+ text: Term, years
+ paragraph: "Repayment and term are one figure: changing one moves the other."
```

`assumptions` (medium dark, medium light, phone dark, phone light):

```diff
- text: built in Term, years
+ text: built in Repayment in the first year, percent
+ textbox "Repayment in the first year, percent": "1.82"
+ text: Term, years
+ paragraph: "Repayment and term are one figure: changing one moves the other."
```
