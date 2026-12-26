## Visual check

198 shots (60 scenes) compared: **11 changed** in 3 scene(s), 0 new, 0 removed, 187 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `compare` | changed 6 of 6 | desktop: 9363–10724 px, area 1304×197 at 28,627 (18.9% of the shot), in `table` / `row "Alex's work 3.1 km (straight line) by c…"`<br>medium: 9363–9596 px, area 740×197 at 112,558 (18.4% of the shot), in `table`<br>phone: size 390×844 → 390×1118, 99446–106958 px, area 390×502 at 0,616 (44.9% of the shot), in `section.compare` |
| `listing-tab-location` | changed 3 of 3 | desktop: size 1360×2003 → 1360×2095, 150599 px, area 1360×700 at 0,1395 (33.4% of the shot), in `tabpanel "Location" (div#radix-_r_b_-content-location)`<br>medium: size 880×1950 → 880×2042, 104205 px, area 880×700 at 0,1342 (34.3% of the shot), in `tabpanel "Location" (div#radix-_r_b_-content-location)`<br>phone: size 390×2064 → 390×2236, 89319 px, area 390×868 at 0,1368 (38.8% of the shot), in `article (article.detail)` |
| `settings-desk-card` | changed 2 of 3 | desktop: 3429 px, area 166×333 at 41,1084 (1.3% of the shot), in `navigation "Sections" (nav.settings-nav)`<br>medium: 3148 px, area 76×909 at 8,1135 (2.5% of the shot), in `navigation "Main" (nav.desk-nav)` |

**Text changes**

`compare`:

```diff
- row "Alex's work 3.1 km (straight line) 11 km (straight line)":
+ row "Alex's work 3.1 km (straight line) by car 6 min by bicycle 15 min on foot 47 min 11 km (straight line) by car 17…
- cell "3.1 km (straight line)"
- cell "11 km (straight line)"
- row "Sam's work 10 km (straight line) 18 km (straight line)":
+ cell "3.1 km (straight line) by car 6 min by bicycle 15 min on foot 47 min"
+ cell "11 km (straight line) by car 17 min by bicycle 45 min on foot 149 min"
+ row "Sam's work 10 km (straight line) by car 16 min by bicycle 44 min on foot 146 min 18 km (straight line) by car 26…
- cell "10 km (straight line)"
- cell "18 km (straight line)"
+ cell "10 km (straight line) by car 16 min by bicycle 44 min on foot 146 min"
+ cell "18 km (straight line) by car 26 min by bicycle 73 min on foot 247 min"
… 1 more changed line(s)
```

`listing-tab-location`:

```diff
- listitem: Alex's work 11 km (straight line)
- listitem: Sam's work 18 km (straight line)
+ listitem: Alex's work 11 km (straight line) by car 17 min · by bicycle 45 min · on foot 149 min
+ listitem: Sam's work 18 km (straight line) by car 26 min · by bicycle 73 min · on foot 247 min
+ paragraph: Travel times come from openrouteservice. It has no public transport and no live traffic.
```
