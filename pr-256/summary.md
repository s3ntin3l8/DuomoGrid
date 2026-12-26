## Visual check

156 shots (53 scenes) compared: **12 changed** in 4 scene(s), 6 new, 0 removed, 138 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `settings-desk-card` | changed 3 of 3 | desktop: size 1360×1303 → 1360×1845, 745132 px, area 1360×1650 at 0,195 (89.4% of the shot), in `div.settings`<br>medium: size 880×1296 → 880×1838, 483536 px, area 880×770 at 0,1068 (41.9% of the shot), in `div.settings-cards`<br>phone: size 390×1588 → 390×2202, 246298 px, area 390×934 at 0,1268 (42.4% of the shot), in `div.settings` |
| `settings-german` | changed 3 of 3 | desktop: size 1360×1343 → 1360×1905, 772687 px, area 1360×1709 at 0,196 (89.7% of the shot), in `div.settings`<br>medium: size 880×1336 → 880×1898, 500990 px, area 880×793 at 0,1105 (41.8% of the shot), in `div.settings-cards`<br>phone: size 390×1641 → 390×2255, 246387 px, area 390×937 at 0,1318 (41.6% of the shot), in `div.settings` |
| `settings-people` | new 3 of 3 |  |
| `settings` | changed 3 of 3 | desktop: size 1360×1303 → 1360×1845, 745135 px, area 1360×1650 at 0,195 (89.4% of the shot), in `div.settings`<br>medium: size 880×1296 → 880×1838, 483536 px, area 880×770 at 0,1068 (41.9% of the shot), in `div.settings-cards`<br>phone: size 390×1588 → 390×2202, 245994 px, area 390×934 at 0,1268 (42.4% of the shot), in `div.settings` |
| `toast-saved` | changed 3 of 3 | desktop: size 1360×1343 → 1360×1905, 775906 px, area 1360×1549 at 0,356 (81.3% of the shot), in `div.settings`<br>medium: size 880×1336 → 880×1898, 511907 px, area 880×1482 at 0,416 (78.1% of the shot), in `div.settings-cards`<br>phone: size 390×1641 → 390×2255, 247202 px, area 390×937 at 0,1318 (41.6% of the shot), in `div.settings` |
| `who-is-this` | new 3 of 3 |  |

**Text changes**

`settings-desk-card` (desktop light):

```diff
+ link "People":
+ /url: "#/settings/people"
+ heading "People" [level=2]
+ paragraph: Names for the people of the household. They say who is who and give no extra access.
+ text: Name of Alex
+ textbox "Name of Alex": Alex
+ button "Rename" [disabled]
+ button "Remove Alex": Remove
+ text: Name of Sam
+ textbox "Name of Sam": Sam
+ button "Rename" [disabled]
+ button "Remove Sam": Remove
… 7 more changed line(s)
```

`settings-desk-card` (medium light, phone light):

```diff
+ heading "People" [level=2]
+ paragraph: Names for the people of the household. They say who is who and give no extra access.
+ text: Name of Alex
+ textbox "Name of Alex": Alex
+ button "Rename" [disabled]
+ button "Remove Alex": Remove
+ text: Name of Sam
+ textbox "Name of Sam": Sam
+ button "Rename" [disabled]
+ button "Remove Sam": Remove
+ strong: Who is using this device?
+ group "Who is using this device?":
… 5 more changed line(s)
```

`settings-german` (desktop light):

```diff
+ link "Personen":
+ /url: "#/settings/people"
+ heading "Personen" [level=2]
+ paragraph: Namen für die Menschen im Haushalt. Sie zeigen, wer wer ist, und geben keine zusätzlichen Rechte.
+ text: Name von Alex
+ textbox "Name von Alex": Alex
+ button "Umbenennen" [disabled]
+ button "Alex entfernen": Entfernen
+ text: Name von Sam
+ textbox "Name von Sam": Sam
+ button "Umbenennen" [disabled]
+ button "Sam entfernen": Entfernen
… 7 more changed line(s)
```

`settings-german` (medium light, phone light):

```diff
+ heading "Personen" [level=2]
+ paragraph: Namen für die Menschen im Haushalt. Sie zeigen, wer wer ist, und geben keine zusätzlichen Rechte.
+ text: Name von Alex
+ textbox "Name von Alex": Alex
+ button "Umbenennen" [disabled]
+ button "Alex entfernen": Entfernen
+ text: Name von Sam
+ textbox "Name von Sam": Sam
+ button "Umbenennen" [disabled]
+ button "Sam entfernen": Entfernen
+ strong: Wer nutzt dieses Gerät?
+ group "Wer nutzt dieses Gerät?":
… 5 more changed line(s)
```

`settings` (desktop light):

```diff
+ link "People":
+ /url: "#/settings/people"
+ heading "People" [level=2]
+ paragraph: Names for the people of the household. They say who is who and give no extra access.
+ text: Name of Alex
+ textbox "Name of Alex": Alex
+ button "Rename" [disabled]
+ button "Remove Alex": Remove
+ text: Name of Sam
+ textbox "Name of Sam": Sam
+ button "Rename" [disabled]
+ button "Remove Sam": Remove
… 7 more changed line(s)
```

`settings` (medium light, phone light):

```diff
+ heading "People" [level=2]
+ paragraph: Names for the people of the household. They say who is who and give no extra access.
+ text: Name of Alex
+ textbox "Name of Alex": Alex
+ button "Rename" [disabled]
+ button "Remove Alex": Remove
+ text: Name of Sam
+ textbox "Name of Sam": Sam
+ button "Rename" [disabled]
+ button "Remove Sam": Remove
+ strong: Who is using this device?
+ group "Who is using this device?":
… 5 more changed line(s)
```

`toast-saved` (desktop light):

```diff
+ link "Personen":
+ /url: "#/settings/people"
+ heading "Personen" [level=2]
+ paragraph: Namen für die Menschen im Haushalt. Sie zeigen, wer wer ist, und geben keine zusätzlichen Rechte.
+ text: Name von Alex
+ textbox "Name von Alex": Alex
+ button "Umbenennen" [disabled]
+ button "Alex entfernen": Entfernen
+ text: Name von Sam
+ textbox "Name von Sam": Sam
+ button "Umbenennen" [disabled]
+ button "Sam entfernen": Entfernen
… 7 more changed line(s)
```

`toast-saved` (medium light, phone light):

```diff
+ heading "Personen" [level=2]
+ paragraph: Namen für die Menschen im Haushalt. Sie zeigen, wer wer ist, und geben keine zusätzlichen Rechte.
+ text: Name von Alex
+ textbox "Name von Alex": Alex
+ button "Umbenennen" [disabled]
+ button "Alex entfernen": Entfernen
+ text: Name von Sam
+ textbox "Name von Sam": Sam
+ button "Umbenennen" [disabled]
+ button "Sam entfernen": Entfernen
+ strong: Wer nutzt dieses Gerät?
+ group "Wer nutzt dieses Gerät?":
… 5 more changed line(s)
```
