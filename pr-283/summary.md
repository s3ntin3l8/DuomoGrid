## Visual check

225 shots (68 scenes) compared: **10 changed** in 3 scene(s), 6 new, 0 removed, 209 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `compare-add` | new 3 of 3 |  |
| `compare-four` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `compare-unpicked` | changed 3 of 3 | desktop: 1868 px, area 362×15 at 99,183 (0.4% of the shot), in `p.lede`<br>medium: 1868 px, area 362×15 at 183,114 (0.7% of the shot), in `p.lede`<br>phone: 1257 px, area 244×15 at 87,108 (1.1% of the shot), in `p.lede` |
| `compare` | changed 6 of 6 | desktop: size 1360×1000 → 1360×1942, 1229983–1350421 px, area 1360×1851 at 0,91 (95.3% of the shot), in `table`<br>medium: size 880×900 → 880×1959, 897410–971598 px, area 880×1937 at 0,22 (98.9% of the shot), in `table`<br>phone: size 390×1118 → 390×2387, 473286–516003 px, area 390×2368 at 0,19 (99.2% of the shot), in `table`<br>axe `empty-table-header` fixed (1 nodes) |
| `settings-desk-card` | changed 1 of 3 | medium: 3148 px, area 76×909 at 8,1135 (2.5% of the shot), in `navigation "Main" (nav.desk-nav)` |

**Text changes**

`compare-unpicked`:

```diff
- paragraph: Pick two or three listings in the shortlist to compare them.
+ paragraph: Pick two to four listings in the shortlist to compare them.
```

`compare` (desktop dark, desktop light, medium dark, medium light):

```diff
- paragraph: Side by side
- text: Augsburg €4,451 Königsbrunn €4,570
+ status: Only Bright three-room flat with balcony fits your €2,200 limit.
+ button "Only show differences"
+ button "Add a listing"
+ region "Try other numbers for all 2":
+ paragraph:
+ strong: Try other numbers for all 2
+ text: Your saved assumptions stay as they are.
+ text: Equity
+ strong: €120,000
+ slider "Equity": "120000"
… 168 more changed line(s)
```

`compare` (phone dark, phone light):

```diff
- paragraph: Side by side
- text: Augsburg €4,451 Königsbrunn €4,570
+ paragraph: 2 picked
+ status: Only Bright three-room flat with balcony fits your €2,200 limit.
+ button "Only show differences"
+ button "Add a listing"
+ region "Try other numbers for all 2":
+ button "Equity €120,000"
+ button "3.7%"
+ button "1.8% repayment"
- row "Bright three-room flat with balcony Detached house with garden":
- columnheader
… 175 more changed line(s)
```
