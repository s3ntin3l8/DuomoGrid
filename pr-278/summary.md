## Visual check

21 shots (4 scenes) compared: **8 changed** in 2 scene(s), 0 new, 0 removed, 13 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `settings` | changed 6 of 6 | desktop: size 1360×2764 → 1360×3086, 408973–430846 px, area 1360×2721 at 0,365 (88.2% of the shot), in `div.settings`<br>medium: size 880×2757 → 880×3079, 253002–274915 px, area 880×354 at 0,2725 (11.5% of the shot), in `section#settings-phone-and-browser`<br>phone: size 390×3401 → 390×3939, 185785–203482 px, area 390×610 at 0,3329 (15.5% of the shot), in `section#settings-phone-and-browser` |
| `shortlist-empty` | changed 2 of 3 | desktop: 8477 px, area 414×44 at 16,530 (1.3% of the shot), in `link "Set up the extension" (a.ui-button)`<br>medium: 8550 px, area 221×100 at 100,667 (2.8% of the shot), in `link "Set up the extension" (a.ui-button)` |

**Text changes**

`settings` (desktop dark, desktop light):

```diff
+ link "Phone and browser":
+ /url: "#/settings/phone-and-browser"
+ heading "Phone and browser" [level=2]
+ paragraph: Each one needs this server's address and the token, once.
+ strong: Browser extension
+ paragraph: Saves the ImmoScout24 or Immowelt exposé you have open.
+ 'link "How to install: Browser extension"':
+ /url: https://github.com/s3ntin3l8/DuomoGrid/blob/main/README.md#extension
+ text: How to install
+ strong: Android app
+ paragraph: Share a listing to DuomoGrid from the portal app or the browser.
+ 'link "How to pair: Android app"':
… 7 more changed line(s)
```

`settings` (medium dark, medium light, phone dark, phone light):

```diff
+ heading "Phone and browser" [level=2]
+ paragraph: Each one needs this server's address and the token, once.
+ strong: Browser extension
+ paragraph: Saves the ImmoScout24 or Immowelt exposé you have open.
+ 'link "How to install: Browser extension"':
+ /url: https://github.com/s3ntin3l8/DuomoGrid/blob/main/README.md#extension
+ text: How to install
+ strong: Android app
+ paragraph: Share a listing to DuomoGrid from the portal app or the browser.
+ 'link "How to pair: Android app"':
+ /url: https://github.com/s3ntin3l8/DuomoGrid/blob/main/android/README.md#install-on-a-phone
+ text: How to pair
… 5 more changed line(s)
```

`shortlist-empty`:

```diff
+ link "Set up the extension":
+ /url: "#/settings/phone-and-browser"
```
