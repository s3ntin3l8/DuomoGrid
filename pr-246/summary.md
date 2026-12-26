## Visual check

66 shots (22 scenes) compared: **28 changed** in 10 scene(s), 6 new, 0 removed, 32 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `assumptions-german` | changed 3 of 3 | desktop: size 1360×3465 → 1360×3425, 63246 px, area 1360×476 at 0,2989 (13.7% of the shot)<br>medium: size 880×3668 → 880×3628, 42686 px, area 880×88 at 0,3580 (2.4% of the shot)<br>phone: size 390×4060 → 390×4020, 23086 px, area 390×128 at 0,3932 (3.2% of the shot) |
| `assumptions` | changed 3 of 3 | desktop: size 1360×3402 → 1360×3362, 60507 px, area 1360×476 at 0,2926 (14% of the shot)<br>medium: size 880×3605 → 880×3565, 39947 px, area 880×88 at 0,3517 (2.4% of the shot)<br>phone: size 390×3961 → 390×3921, 20347 px, area 390×128 at 0,3833 (3.2% of the shot) |
| `listing-apartment` | changed 3 of 3 | desktop: size 1360×3209 → 1360×3161, 117180 px, area 1360×704 at 0,2505 (21.9% of the shot)<br>medium: size 880×4228 → 880×4180, 89140 px, area 880×1106 at 0,3122 (26.2% of the shot), in `article (article.detail)`<br>phone: size 390×4398 → 390×4350, 62885 px, area 390×1146 at 0,3252 (26.1% of the shot), in `section.block` |
| `listing-german` | changed 3 of 3 | desktop: size 1360×2576 → 1360×2528, 124040 px, area 1360×704 at 0,1872 (27.3% of the shot)<br>medium: size 880×3524 → 880×3476, 96250 px, area 880×1126 at 0,2398 (32% of the shot), in `article (article.detail)`<br>phone: size 390×3654 → 390×3606, 70030 px, area 390×1166 at 0,2488 (31.9% of the shot), in `section.block` |
| `listing-house` | changed 3 of 3 | desktop: size 1360×2576 → 1360×2528, 116900 px, area 1360×704 at 0,1872 (27.3% of the shot)<br>medium: size 880×3488 → 880×3440, 88824 px, area 880×1106 at 0,2382 (31.7% of the shot), in `article (article.detail)`<br>phone: size 390×3598 → 390×3550, 62569 px, area 390×1146 at 0,2452 (31.9% of the shot), in `section.block` |
| `listing-multi` | changed 3 of 3 | desktop: size 1360×2826 → 1360×2778, 117695 px, area 1360×704 at 0,2122 (24.9% of the shot)<br>medium: size 880×3803 → 880×3755, 89645 px, area 880×1106 at 0,2697 (29.1% of the shot), in `article (article.detail)`<br>phone: size 390×3986 → 390×3938, 63390 px, area 390×1146 at 0,2840 (28.8% of the shot), in `section.block` |
| `listing-plot` | changed 3 of 3 | desktop: size 1360×2354 → 1360×2306, 116306 px, area 1360×704 at 0,1650 (29.9% of the shot)<br>medium: size 880×3011 → 880×2963, 88335 px, area 880×1106 at 0,1905 (36.7% of the shot), in `article (article.detail)`<br>phone: size 390×3098 → 390×3050, 62078 px, area 390×1146 at 0,1952 (37% of the shot), in `section.block` |
| `listing-remove-confirm` | new 3 of 3 |  |
| `listing-rent` | changed 3 of 3 | desktop: size 1360×2107 → 1360×2059, 117054 px, area 1360×704 at 0,1403 (33.4% of the shot)<br>medium: size 880×2753 → 880×2705, 89120 px, area 880×1106 at 0,1647 (40.2% of the shot), in `article (article.detail)`<br>phone: size 390×2839 → 390×2791, 62865 px, area 390×1146 at 0,1693 (40.4% of the shot), in `section.block` |
| `shortlist-filtered-empty` | changed 2 of 3 | desktop: size 1360×2896 → 1360×2848, 117247 px, area 1360×704 at 0,2192 (24.3% of the shot)<br>medium: size 880×4040 → 880×3992, 89239 px, area 880×1106 at 0,2934 (27.4% of the shot), in `article (article.detail)` |
| `shortlist` | changed 2 of 3 | desktop: size 1360×2896 → 1360×2848, 117247 px, area 1360×704 at 0,2192 (24.3% of the shot)<br>medium: size 880×4040 → 880×3992, 89239 px, area 880×1106 at 0,2934 (27.4% of the shot), in `article (article.detail)` |
| `toast-saved` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |

**Text changes**

`assumptions-german`:

```diff
- button "Einstellungen speichern"
+ status
+ alert
```

`assumptions`:

```diff
- button "Save settings"
+ status
+ alert
```

`listing-apartment`:

```diff
- button "Save notes"
+ status
+ alert
```

`listing-german`:

```diff
- button "Notizen speichern"
+ status
+ alert
```

`listing-house`:

```diff
- button "Save notes"
+ status
+ alert
```

`listing-multi`:

```diff
- button "Save notes"
+ status
+ alert
```

`listing-plot`:

```diff
- button "Save notes"
+ status
+ alert
```

`listing-rent`:

```diff
- button "Save notes"
+ status
+ alert
```

2 more text change(s) in `summary.json` (`text`).
