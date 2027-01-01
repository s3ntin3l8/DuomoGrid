## Visual check

440 shots (122 scenes) compared: **18 changed** in 3 scene(s), 47 new, 0 removed, 375 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `assistant-configured` | new 6 of 6 |  |
| `assistant-conversation` | new 6 of 6 |  |
| `assistant-german` | new 3 of 3 |  |
| `assistant-long-question` | new 6 of 6 |  |
| `assistant-proposal` | new 6 of 6 | axe `heading-order` (moderate): 0 → 1 nodes |
| `assistant-waiting` | new 6 of 6 |  |
| `compare-ask` | new 3 of 3 |  |
| `listing-ask-checklist` | changed 6 of 6 | desktop: 49626–50774 px, area 418×976 at 942,12 (14% of the shot), in `region "Proposed checklist answers for Bright t…" (section.chat-proposal)`<br>medium: 42029–43280 px, area 418×876 at 462,12 (19.9% of the shot), in `region "Proposed checklist answers for Bright t…" (section.chat-proposal)`<br>phone: 26318–27800 px, area 390×608 at 0,224 (24.5% of the shot), in `list in region "Proposed checklist answers for Bright t…"` |
| `listing-ask-german` | new 3 of 3 |  |
| `listing-ask-proposal` | changed 6 of 6 | desktop: 46126–54884 px, area 418×976 at 942,12 (14% of the shot), in `region "Proposed changes to Bright three-room f…" (section.chat-proposal)`<br>medium: 41678–42993 px, area 418×876 at 462,12 (19.9% of the shot), in `list in region "Proposed changes to Bright three-room f…"`<br>phone: 25198–25988 px, area 390×608 at 0,224 (24.5% of the shot), in `div.ask-body in dialog "Assistant"` |
| `listing-ask-viewing` | changed 6 of 6 | desktop: 49105–49217 px, area 418×976 at 942,12 (14% of the shot), in `div.chat-log in dialog "Assistant"`<br>medium: 50842–53258 px, area 418×876 at 462,12 (19.9% of the shot), in `div.chat-log in dialog "Assistant"`<br>phone: 26937–26968 px, area 390×608 at 0,224 (24.5% of the shot), in `div.ask-body in dialog "Assistant"` |
| `listing-ask` | new 6 of 6 |  |
| `shortlist-ask` | new 2 of 2 |  |

**Text changes**

`listing-ask-checklist`:

```diff
- combobox "Chat scope":
- option "This listing" [selected]
- option "All saved listings"
+ status
+ combobox "Chat scope":
+ option "This listing" [selected]
+ option "All saved listings"
+ button "Suggestions"
- button "Fill in the value estimate"
- button "What should I ask the agent?"
- button "Is the price fair?"
- button "What if I negotiate 10% off the asking price?"
… 6 more changed line(s)
```

`listing-ask-proposal`:

```diff
- combobox "Chat scope":
- option "This listing" [selected]
- option "All saved listings"
+ status
+ combobox "Chat scope":
+ option "This listing" [selected]
+ option "All saved listings"
+ button "Suggestions"
- button "Fill in the value estimate"
- button "What should I ask the agent?"
- button "Is the price fair?"
- button "What if I negotiate 10% off the asking price?"
… 6 more changed line(s)
```

`listing-ask-viewing`:

```diff
- combobox "Chat scope":
- option "This listing" [selected]
- option "All saved listings"
+ status
+ combobox "Chat scope":
+ option "This listing" [selected]
+ option "All saved listings"
+ button "Suggestions"
- button "Fill in the value estimate"
- button "What should I ask the agent?"
- button "Is the price fair?"
- button "What if I negotiate 10% off the asking price?"
… 6 more changed line(s)
```
