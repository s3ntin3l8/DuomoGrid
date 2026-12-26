## Visual check

54 shots (18 scenes) compared: **3 changed** in 1 scene(s), 9 new, 0 removed, 42 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `assumptions-german` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes (phone light) |
| `listing-german` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes (phone light) |
| `settings-german` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes (phone light) |
| `settings` | changed 3 of 3 | desktop: 28191 px, area 640×491 at 348,419 (23.1% of the shot), in `section.block`<br>medium: size 880×920 → 880×964, 65662 px, area 880×545 at 0,419 (56.5% of the shot), in `main (main.main)`<br>phone: size 390×1092 → 390×1158, 48584 px, area 390×569 at 0,589 (49.1% of the shot), in `section.block` |

**Text changes**

`settings`:

```diff
+ heading "Language" [level=3]
+ group "Language":
+ button "English" [pressed]
+ button "Deutsch"
```
