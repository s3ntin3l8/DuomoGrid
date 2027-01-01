## Visual check

18 shots (4 scenes) compared: **3 changed** in 1 scene(s), 3 new, 0 removed, 12 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `listing-correct` | new 3 of 3 |  |
| `listing-tab-property` | changed 3 of 3 | desktop: size 1360×2394 → 1360×2900, 756754 px, area 1360×1514 at 0,1386 (52.2% of the shot), in `section.block`<br>medium: size 880×2715 → 880×3475, 728674 px, area 880×2158 at 0,1317 (62.1% of the shot), in `article (article.detail)`<br>phone: size 390×2797 → 390×3537, 329477 px, area 390×2286 at 0,1251 (64.6% of the shot), in `section.block` |

**Text changes**

`listing-tab-property`:

```diff
- paragraph: A later save from the exposé replaces these. Warm rent and the condo fee stay as saved.
- text: City
+ paragraph: A later save from the exposé replaces these. A changed address does not move the point on the map.
+ group "Place":
+ text: Place City
+ text: Street and number
+ textbox "Street and number": Beispielstraße 17
+ text: Postal code
+ textbox "Postal code": "86343"
- text: Type
+ group "Home":
+ text: Home Type
… 27 more changed line(s)
```
