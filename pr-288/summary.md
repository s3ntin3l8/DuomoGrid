## Visual check

219 shots (66 scenes) compared: **27 changed** in 8 scene(s), 0 new, 0 removed, 192 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `settings-calendar` | changed 3 of 3 | desktop: size 1360×3086 → 1360×3337, 442360 px, area 1360×1533 at 0,1804 (45.9% of the shot), in `div.settings-cards`<br>medium: size 880×3079 → 880×3330, 321889 px, area 880×1533 at 0,1797 (46% of the shot), in `div.settings-cards`<br>phone: size 390×3939 → 390×4290, 231605 px, area 390×2181 at 0,2109 (50.8% of the shot), in `div.settings` |
| `settings-desk-card` | changed 3 of 3 | desktop: size 1360×3086 → 1360×3337, 442360 px, area 1360×1533 at 0,1804 (45.9% of the shot), in `div.settings-cards`<br>medium: size 880×3079 → 880×3330, 321889 px, area 880×1533 at 0,1797 (46% of the shot), in `div.settings-cards`<br>phone: size 390×3939 → 390×4290, 231985 px, area 390×2181 at 0,2109 (50.8% of the shot), in `div.settings` |
| `settings-german` | changed 3 of 3 | desktop: size 1360×3342 → 1360×3633, 514099 px, area 1360×1749 at 0,1884 (48.1% of the shot), in `div.settings-cards`<br>medium: size 880×3335 → 880×3626, 374425 px, area 880×1749 at 0,1877 (48.2% of the shot), in `div.settings-cards`<br>phone: size 390×4032 → 390×4403, 248012 px, area 390×2221 at 0,2182 (50.4% of the shot), in `div.settings` |
| `settings-people` | changed 3 of 3 | desktop: size 1360×3086 → 1360×3337, 442360 px, area 1360×1533 at 0,1804 (45.9% of the shot), in `div.settings-cards`<br>medium: size 880×3079 → 880×3330, 321889 px, area 880×1533 at 0,1797 (46% of the shot), in `div.settings-cards`<br>phone: size 390×3939 → 390×4290, 231985 px, area 390×2181 at 0,2109 (50.8% of the shot), in `div.settings` |
| `settings-place-point` | changed 3 of 3 | desktop: size 1360×3619 → 1360×3870, 466173 px, area 1360×2066 at 0,1804 (53.4% of the shot), in `div.settings-cards`<br>medium: size 880×3612 → 880×3863, 351069 px, area 880×2066 at 0,1797 (53.5% of the shot), in `div.settings-cards`<br>phone: size 390×4540 → 390×4891, 252774 px, area 390×2782 at 0,2109 (56.9% of the shot), in `div.settings` |
| `settings-places` | changed 3 of 3 | desktop: size 1360×3086 → 1360×3337, 445828 px, area 1360×1533 at 0,1804 (45.9% of the shot), in `div.settings-cards`<br>medium: size 880×3079 → 880×3330, 330739 px, area 880×1533 at 0,1797 (46% of the shot), in `div.settings-cards`<br>phone: size 390×3939 → 390×4290, 231985 px, area 390×2181 at 0,2109 (50.8% of the shot), in `div.settings` |
| `settings` | changed 6 of 6 | desktop: size 1360×3086 → 1360×3337, 418813–442360 px, area 1360×1533 at 0,1804 (45.9% of the shot), in `div.settings-cards`<br>medium: size 880×3079 → 880×3330, 298356–321889 px, area 880×1533 at 0,1797 (46% of the shot), in `div.settings-cards`<br>phone: size 390×3939 → 390×4290, 219208–231605 px, area 390×2181 at 0,2109 (50.8% of the shot), in `div.settings` |
| `toast-saved` | changed 3 of 3 | desktop: size 1360×3342 → 1360×3633, 518817 px, area 1360×1749 at 0,1884 (48.1% of the shot), in `div.settings-cards`<br>medium: size 880×3335 → 880×3626, 389646 px, area 880×1749 at 0,1877 (48.2% of the shot), in `div.settings-cards`<br>phone: size 390×4032 → 390×4403, 249995 px, area 390×2221 at 0,2182 (50.4% of the shot), in `div.settings` |

**Text changes**

`settings-calendar`:

```diff
+ strong: Phone notifications
+ paragraph: Hear it on your phone when a home is saved, rated or commented on, or its price drops.
+ switch "Send notifications to Alex" [checked]
+ text: Send notifications to Alex
+ paragraph: Install the ntfy app, add the server https://ntfy.demo.invalid and subscribe to this topic. Anyone who kno…
+ text: duomo-demo-topic-not-a-real-one
+ 'button "Copy: Topic"': Copy
+ status
+ button "Send a test"
```

`settings-desk-card`:

```diff
+ strong: Phone notifications
+ paragraph: Hear it on your phone when a home is saved, rated or commented on, or its price drops.
+ switch "Send notifications to Alex" [checked]
+ text: Send notifications to Alex
+ paragraph: Install the ntfy app, add the server https://ntfy.demo.invalid and subscribe to this topic. Anyone who kno…
+ text: duomo-demo-topic-not-a-real-one
+ 'button "Copy: Topic"': Copy
+ status
+ button "Send a test"
```

`settings-german`:

```diff
+ strong: Benachrichtigungen aufs Handy
+ paragraph: Eine Nachricht aufs Handy, wenn eine Immobilie gespeichert, bewertet oder kommentiert wird oder ihr Preis …
+ switch "Benachrichtigungen an Alex senden" [checked]
+ text: Benachrichtigungen an Alex senden
+ paragraph: Die ntfy-App installieren, den Server https://ntfy.demo.invalid hinzufügen und dieses Thema abonnieren. We…
+ text: duomo-demo-topic-not-a-real-one
+ 'button "Kopieren: Thema"': Kopieren
+ status
+ button "Test senden"
```

`settings-people`:

```diff
+ strong: Phone notifications
+ paragraph: Hear it on your phone when a home is saved, rated or commented on, or its price drops.
+ switch "Send notifications to Alex" [checked]
+ text: Send notifications to Alex
+ paragraph: Install the ntfy app, add the server https://ntfy.demo.invalid and subscribe to this topic. Anyone who kno…
+ text: duomo-demo-topic-not-a-real-one
+ 'button "Copy: Topic"': Copy
+ status
+ button "Send a test"
```

`settings-place-point`:

```diff
+ strong: Phone notifications
+ paragraph: Hear it on your phone when a home is saved, rated or commented on, or its price drops.
+ switch "Send notifications to Alex" [checked]
+ text: Send notifications to Alex
+ paragraph: Install the ntfy app, add the server https://ntfy.demo.invalid and subscribe to this topic. Anyone who kno…
+ text: duomo-demo-topic-not-a-real-one
+ 'button "Copy: Topic"': Copy
+ status
+ button "Send a test"
```

`settings-places`:

```diff
+ strong: Phone notifications
+ paragraph: Hear it on your phone when a home is saved, rated or commented on, or its price drops.
+ switch "Send notifications to Alex" [checked]
+ text: Send notifications to Alex
+ paragraph: Install the ntfy app, add the server https://ntfy.demo.invalid and subscribe to this topic. Anyone who kno…
+ text: duomo-demo-topic-not-a-real-one
+ 'button "Copy: Topic"': Copy
+ status
+ button "Send a test"
```

`settings`:

```diff
+ strong: Phone notifications
+ paragraph: Hear it on your phone when a home is saved, rated or commented on, or its price drops.
+ switch "Send notifications to Alex" [checked]
+ text: Send notifications to Alex
+ paragraph: Install the ntfy app, add the server https://ntfy.demo.invalid and subscribe to this topic. Anyone who kno…
+ text: duomo-demo-topic-not-a-real-one
+ 'button "Copy: Topic"': Copy
+ status
+ button "Send a test"
```

`toast-saved`:

```diff
+ strong: Benachrichtigungen aufs Handy
+ paragraph: Eine Nachricht aufs Handy, wenn eine Immobilie gespeichert, bewertet oder kommentiert wird oder ihr Preis …
+ switch "Benachrichtigungen an Alex senden" [checked]
+ text: Benachrichtigungen an Alex senden
+ paragraph: Die ntfy-App installieren, den Server https://ntfy.demo.invalid hinzufügen und dieses Thema abonnieren. We…
+ text: duomo-demo-topic-not-a-real-one
+ 'button "Kopieren: Thema"': Kopieren
+ status
+ button "Test senden"
```
