## Visual check

373 shots (108 scenes) compared: **12 changed** in 3 scene(s), 9 new, 0 removed, 352 identical.

> **Health gate: 3 shot(s) with new findings** (3 new console error(s), 0 new or increased serious/critical axe rule(s)): `assistant-failed.desktop.light.png`, `assistant-failed.medium.light.png`, `assistant-failed.phone.light.png`. `--fail-on-health` fails on these.

| Scene | Result | Where and what |
| --- | --- | --- |
| `assistant-configured` | changed 6 of 6 | desktop: 52113–56507 px, area 1316×931 at 28,69 (90.1% of the shot), in `div.assistant-main`<br>medium: 40376–43048 px, area 736×860 at 112,24 (79.9% of the shot), in `div.assistant-talk`<br>phone: size 390×879 → 390×844, 48871–50682 px, area 390×863 at 0,16 (98.2% of the shot), in `div.assistant-column` |
| `assistant-conversation` | new 6 of 6 |  |
| `assistant-failed` | new 3 of 3 | new console error: `Failed to load resource: the server responded with a status of 500 (Internal Server Error)` |
| `assistant-german` | changed 3 of 3 | desktop: 59826 px, area 1316×931 at 28,69 (90.1% of the shot), in `div.assistant-main`<br>medium: 46323 px, area 736×860 at 112,23 (79.9% of the shot), in `div.assistant-talk`<br>phone: size 390×879 → 390×844, 54853 px, area 390×863 at 0,16 (98.2% of the shot), in `div.assistant-column` |
| `assistant` | changed 3 of 3 | desktop: 25663 px, area 1002×183 at 28,94 (13.5% of the shot), in `div.assistant-column`<br>medium: 16648 px, area 734×183 at 112,25 (17% of the shot), in `div.assistant-column`<br>phone: 18033 px, area 355×241 at 16,19 (26% of the shot), in `div.assistant-column` |

**Text changes**

`assistant-configured` (desktop dark, desktop light):

```diff
- paragraph: Backed by DuomoGrid's deterministic calculator
- heading "Ask AI" [level=1]
- paragraph: The assistant calls DuomoGrid's analysis and comparison tools for every number instead of guessing transfe…
- group "Chat scope":
- 'button "This listing: Loft flat with gallery" [pressed]'
- button "All saved listings"
- text: Question
+ heading "Ask the assistant" [level=1]
+ paragraph: Every figure in an answer comes from the same calculator the listings use.
- /placeholder: Ask about "Loft flat with gallery" (e.g. "What if I offer 420,000 € and interest is 3.9%?")
+ /placeholder: Ask about this listing
+ button "Send" [disabled]
… 15 more changed line(s)
```

`assistant-configured` (medium dark, medium light):

```diff
- paragraph: Backed by DuomoGrid's deterministic calculator
- heading "Ask AI" [level=1]
- paragraph: The assistant calls DuomoGrid's analysis and comparison tools for every number instead of guessing transfe…
- group "Chat scope":
- 'button "This listing: Loft flat with gallery" [pressed]'
- button "All saved listings"
- text: Question
- textbox "Question":
- /placeholder: Ask about "Loft flat with gallery" (e.g. "What if I offer 420,000 € and interest is 3.9%?")
+ heading "Ask the assistant" [level=1]
+ combobox "Chat scope":
+ option "This listing" [selected]
… 10 more changed line(s)
```

`assistant-configured` (phone dark, phone light):

```diff
- paragraph: Backed by DuomoGrid's deterministic calculator
- heading "Ask AI" [level=1]
- paragraph: The assistant calls DuomoGrid's analysis and comparison tools for every number instead of guessing transfe…
- group "Chat scope":
- 'button "This listing: Loft flat with gallery" [pressed]'
- button "All saved listings"
- text: Question
- textbox "Question":
- /placeholder: Ask about "Loft flat with gallery" (e.g. "What if I offer 420,000 € and interest is 3.9%?")
+ heading "Ask" [level=1]
+ combobox "Chat scope":
+ option "This listing" [selected]
… 10 more changed line(s)
```

`assistant-german` (desktop light):

```diff
- paragraph: Gestützt auf den deterministischen Rechner von DuomoGrid
- heading "KI fragen" [level=1]
- paragraph: Der Assistent nutzt für jede Zahl die Analyse- und Vergleichswerkzeuge von DuomoGrid, statt Grunderwerbste…
- group "Bezug des Chats":
- 'button "Dieses Angebot: Loft flat with gallery" [pressed]'
- button "Alle gespeicherten Angebote"
- text: Frage
+ heading "Assistent fragen" [level=1]
+ paragraph: Jede Zahl in einer Antwort stammt aus demselben Rechner, den auch die Angebote nutzen.
- /placeholder: Frage zu „Loft flat with gallery“ (z. B. „Was, wenn das Angebot 420.000 € und der Zins 3,9% beträgt?“)
+ /placeholder: Frage zu diesem Angebot
+ button "Senden" [disabled]
… 15 more changed line(s)
```

`assistant-german` (medium light):

```diff
- paragraph: Gestützt auf den deterministischen Rechner von DuomoGrid
- heading "KI fragen" [level=1]
- paragraph: Der Assistent nutzt für jede Zahl die Analyse- und Vergleichswerkzeuge von DuomoGrid, statt Grunderwerbste…
- group "Bezug des Chats":
- 'button "Dieses Angebot: Loft flat with gallery" [pressed]'
- button "Alle gespeicherten Angebote"
- text: Frage
- textbox "Frage":
- /placeholder: Frage zu „Loft flat with gallery“ (z. B. „Was, wenn das Angebot 420.000 € und der Zins 3,9% beträgt?“)
+ heading "Assistent fragen" [level=1]
+ combobox "Bezug des Chats":
+ option "Dieses Angebot" [selected]
… 10 more changed line(s)
```

`assistant-german` (phone light):

```diff
- paragraph: Gestützt auf den deterministischen Rechner von DuomoGrid
- heading "KI fragen" [level=1]
- paragraph: Der Assistent nutzt für jede Zahl die Analyse- und Vergleichswerkzeuge von DuomoGrid, statt Grunderwerbste…
- group "Bezug des Chats":
- 'button "Dieses Angebot: Loft flat with gallery" [pressed]'
- button "Alle gespeicherten Angebote"
- text: Frage
- textbox "Frage":
- /placeholder: Frage zu „Loft flat with gallery“ (z. B. „Was, wenn das Angebot 420.000 € und der Zins 3,9% beträgt?“)
+ heading "Fragen" [level=1]
+ combobox "Bezug des Chats":
+ option "Dieses Angebot" [selected]
… 10 more changed line(s)
```

`assistant` (desktop light, medium light):

```diff
- paragraph: Agent assistant
- heading "Ask AI" [level=1]
+ heading "Ask the assistant" [level=1]
+ paragraph: Every figure in an answer comes from the same calculator the listings use.
```

`assistant` (phone light):

```diff
- paragraph: Agent assistant
- heading "Ask AI" [level=1]
+ heading "Ask" [level=1]
+ paragraph: Every figure in an answer comes from the same calculator the listings use.
```
