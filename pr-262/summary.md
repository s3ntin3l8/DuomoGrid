## Visual check

123 shots (42 scenes) compared: **4 changed** in 2 scene(s), 6 new, 0 removed, 113 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `listing-remove-confirm` | changed 3 of 3 | desktop: 24494 px, area 863×463 at 440,152 (23.1% of the shot), in `div.lp-lead`<br>medium: 24342 px, area 659×483 at 200,83 (29.6% of the shot), in `div.lp-decide in complementary "Verdict and your decision"`<br>phone: 29832 px, area 390×742 at 0,77 (52.4% of the shot), in `dialog "Remove this listing?" (div#radix-_r_a_)` |
| `listing-tab-history` | changed 1 of 3 | phone: 1143 px, area 357×44 at 16,627 (2.9% of the shot), in `div.ui-tabs-bar` |
| `viewer-floorplans` | new 3 of 3 |  |
| `viewer-photos` | new 3 of 3 |  |

**Text changes**

`listing-remove-confirm`:

```diff
- dialog "Remove Detached house with garden?":
+ dialog "Remove this listing?":
- heading "Remove Detached house with garden?" [level=2]
- button "Close": ×
- paragraph: Pass keeps the listing. Remove deletes it and its price history.
- button "Keep"
- button "Remove listing"
+ heading "Remove this listing?" [level=2]
+ paragraph: Detached house with garden, with your notes, your own files and its price history. This cannot be undone.
+ button "Keep it"
+ button "Move to Passed instead"
+ button "Remove"
```
