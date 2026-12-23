# DESIGN.md — the desk and the apps' own screens

The agreed design for DuomoGrid's desk (`web/`), the extension popup and the share screens of the
Android and iOS apps. Read it before changing `web/`, `extension/popup.*` or a native share screen.

The mockups in `mockups/` are static HTML, one file per screen. Open a file in a browser to see it,
or read it for exact sizes, colours and wording. They are the reference for layout and copy. They are
not code to copy: the desk stays React with plain CSS.

Sample data in the mockups is invented (Leipzig listings). Where a mockup shows a figure the server
does not return today, the table in "What needs the server" says so. Never invent such a figure in the
desk and never show `0` for an unknown one.

## Principles

1. **The decision first.** Every screen leads with the answer (verdict, monthly cost against the
   limit, cash needed) and puts property facts after it.
2. **One place per thing.** Shortlist, a listing, Compare, Assumptions, the assistant and Settings are
   separate screens with their own address. Nothing is a mode of another screen.
3. **Cost types stay apart.** Buying costs (once), financing, and running costs (monthly) are separate
   blocks with their own totals. They are never one table.
4. **Try, then keep.** A changed figure in a calculator is a trial. It changes nothing saved until the
   user presses "Make these my assumptions".
5. **Say what is unknown.** A missing value reads "not stated" or "ask", with the question to put to
   the agent. Rentals and plots show "not scored" and no number.
6. **Plain words.** Labels say what a thing is ("Each month", "Cash to close"), not what the code
   calls it. City names and listing text stay as published, in every language.

## Tokens

The target values. They will live as CSS custom properties in `web/src/tokens.css`, a file the
redesign adds; until then the desk's colours are in `web/src/styles.css`, some with other values
(`--muted`, `--warn`, `--line`). Components use the tokens, never the raw values.

| Token | Value | Use |
|---|---|---|
| `--paper` | `#f3efe6` | page background |
| `--sheet` | `#faf7f1` | cards, bars, panels |
| `--sunk` | `#efe9dc` | group headers, quiet boxes |
| `--ink` | `#1c1712` | text, primary buttons |
| `--muted` | `#5f574f` | secondary text |
| `--cedar` | `#9c4228` | the one accent: main call to action, active tab, limit line |
| `--good` | `#21543a` | under the limit, price down, strong score |
| `--warn` | `#7a4f0e` | check first, price up |
| `--bad` | `#8c2f2f` | over the limit, errors, destructive buttons |
| `--info` | `#3d4c5c` | rentals, market notes |
| `--line` | `#d9d2c5` | card borders |
| `--line-strong` | `#cfc7b9` | input and button borders |
| `--line-soft` | `#e3dccf` | row separators |
| `--on-solid` | `#ffffff` | text on `--ink`, `--cedar`, `--good`, `--warn`, `--bad` and `--info` fills |
| `--track` | `#e4ddd0` | the empty part of a bar or ring |
| `--bar-second` | `#b9a98f` | the second part of a stacked bar (running costs) |
| `--good-soft` | `#e3ede6` | background of a good tag or notice |
| `--warn-soft` | `#f6ead9` | background of a warn tag or notice |
| `--bad-soft` | `#f6e4e1` | background of an error notice |
| `--info-soft` | `#e8edf1` | background of an info tag or notice |

Other colours in the mockups are stand-ins and get no token: the flat blocks in place of photos
(`#cdbfa8` and similar) and the drawn map (`#e6e0d2` ground, green and white shapes). The desk shows
real photos and the real map there.

- **Type:** Inter for text and controls, Source Serif 4 for page titles, card titles and large
  figures. The redesign bundles both with the desk, so nothing is loaded from another host (the mockups load
  them from Google Fonts; the desk today uses system fonts). Figures use tabular numbers.
  Body 15 px, secondary 13 px, labels 12 px uppercase with letter spacing, page title 32 px.
- **Shape:** cards 12 px radius with a 1 px border and no shadow. Controls 8 px. Chips are pills.
  Only overlays (panel, dialog, popover) have a shadow.
- **Space:** a 4 px scale (4, 8, 12, 16, 24, 32, 48).
- **Touch:** every control is at least 44 px high on a phone and 36 px on a desktop.
- **Score colours:** `--good`, `--cedar`, `--warn` and `--bad` from best to worst, on the verdict
  bands the analysis already uses (`WORTH_A_LOOK` in `src/domain/analyze.ts` is the lower edge of
  cedar). A score is always shown with its number and verdict words, never by colour alone.
- **Numbers and dates:** always through `web/src/format.ts`. The format is a setting of the device
  under Settings ("Numbers and dates"): English (`€289,000`, `3.6%`, `14 Dec 2026`), which is what
  the desk does today and the default, or German (`289.000 €`, `3,6 %`, `14.12.2026`), which is
  what the mockups show. It changes how figures are written, never the language of the interface.

## Language

The interface is in English or German. The mockups show the English text; it is the reference for
what a label says, and the German text says the same thing.

- **Setting:** "Language" under Settings, with English and Deutsch, kept on the device next to
  "Numbers and dates". English is the default. The two settings are independent.
- **Every visible text** in the desk comes from the message catalog (`web/src/i18n/`), in both
  languages. A text written straight into a component is a defect.
- **Text from the analysis** (flags, score notes, verdicts) is translated from a code, not from the
  English sentence.
- **Never translated:** listing titles, addresses, the seller's text, the user's notes, and the
  questions for the agent, which are written in German in either language.
- **The popup and the apps' own screens** follow the language of the browser or the phone, as those
  platforms expect. They have no language setting of their own.
- **German wording:** write without "du" or "Sie" where possible
  ("Zur Merkliste hinzufügen"), otherwise "du". Use the terms of German listings and loan offers:

| English | German |
|---|---|
| Shortlist | Merkliste |
| Compare | Vergleich |
| Assumptions | Annahmen |
| Settings | Einstellungen |
| Each month | Monatlich |
| Cash to close | Benötigtes Eigenkapital |
| Buying costs | Kaufnebenkosten |
| Property transfer tax | Grunderwerbsteuer |
| Notary and land register | Notar und Grundbuch |
| Agent's commission | Maklerprovision |
| Equity | Eigenkapital |
| Interest rate | Sollzins |
| Repayment in the first year | Anfängliche Tilgung |
| Fixed for | Zinsbindung |
| Loan payment | Kreditrate |
| Running costs | Laufende Kosten |
| Condo fee | Hausgeld |
| Cold rent, warm rent | Kaltmiete, Warmmiete |
| Deposit | Kaution |
| Land value | Bodenrichtwert |
| Your limit | Dein Limit |
| Questions for the agent | Fragen an den Makler |
| Seller's text | Text des Anbieters |
| Not stated | Keine Angabe |
| Not scored | Ohne Bewertung |
| Open, Visit, Offer, Pass | Offen, Besichtigung, Angebot, Verworfen |

## Widths

| Name | Width | Navigation | Example |
|---|---|---|---|
| phone | under 600 px | bottom bar: Shortlist, Map, Compare, Ask, Settings | `PhoneList.html` |
| medium | 600 to 1099 px | rail on the left: Shortlist, Compare, Ask, Settings | `FoldList.html` (an unfolded foldable) |
| desktop | 1100 px and wider | top bar: Shortlist, Compare, Assumptions, "Ask the assistant", Settings | `Main.html` |

The apps show the desk in a web view, so these widths are also the apps' layouts. On a phone and at
medium width, Assumptions is reached from Settings. The 880 px width of the foldable mockups is an
assumption, not a measured device width; the layout must hold across the whole medium range.

## Screens

| Screen | Address | Mockups |
|---|---|---|
| Shortlist beside the map | `#/` | `Main`, `PhoneList`, `PhoneMap`, `FoldList`, `Empty`, `PhoneEmpty` |
| Shortlist with filters and changes | `#/` | `Changes` |
| A listing | `#/listing/<id>/<tab>` | `Detail`, `PhoneDetail`, `FoldDetail`, `Rent`, `Plot`, `MultiFamily`, `Status` |
| Compare | `#/compare` | `Compare`, `PhoneCompare` |
| Assumptions | `#/assumptions` | `Assumptions`, `PhoneAssumptions` |
| Assistant, full page | `#/ask` | `Assistant`, `PhoneAsk` |
| Assistant, side panel | over a listing or Compare | `DetailAsk`, `PhoneDetailAsk` |
| Settings | `#/settings` | `Settings`, `PhoneSettings` |
| Upcoming | `#/upcoming` | none; a single column of days |
| Sign-in | before anything else | `Gate`, `PhoneGate` |
| Viewer, dialog, banners | over a screen | `Overlays` |
| Print summary | print of a listing | `Print` |
| Extension popup | `extension/popup.html` | `Save` |
| Share screen of the apps | native | `PhoneShare`, `PhoneShareQueued` |

### A listing

A header (kind, title, one line of facts), the photo, and a **verdict card**: score ring with the
verdict in words, four figures (price, per m², each month, cash to close), the status buttons, and
"Draft questions for the agent" as the one cedar button.

Below it nine tabs, in this order, with short names so they fit one line on a desktop. The tab is
part of the address. On a phone the tabs scroll sideways as pills.

| Tab | Holds |
|---|---|
| **Overview** | the reasons behind the verdict, the maximum offer, the shared notes, the comments, a notice when this may be the same home as another saved one |
| **Costs** | the calculator: buying costs, financing, running costs; a renovation budget as its own line; for a plot, "Plot plus house" |
| **Property** | facts, energy, the form to correct them; for a plot the application deadline and the duty to build |
| **Seller's text** | the description and what was read from it |
| **Questions** | the questions for the agent and the draft message |
| **Visit** | viewings and deadlines, the viewing checklist, the household's own photos and documents |
| **Location** | the listing on a map, distances and travel times to the household's places, what is nearby, flood zone, heritage protection |
| **Value** | the estimated value with its methods and inputs (including a Mietspiegel), saved listings like it, the district sale band, the land value, rent against buying |
| **History** | price history and observations |

The verdict card also carries the rating (Like, Unsure, No) with everyone's view, under the four
figures, and the next viewing or deadline next to the status buttons. A listing linked to the same
home on another portal says "Also on Immowelt" with that price in the header.

The Costs tab is a calculator: a dark summary band, then numbered blocks "1 · Buying costs",
"2 · Financing" (equity, interest, repayment in the first year), "3 · Running costs", and what the
loan looks like after the fixed period. Changing a figure recalculates in the browser.

Rentals, plots and multi-family houses use the same frame with their own figures and blocks
(`Rent`, `Plot`, `MultiFamily`).

### Compare

A one-sentence verdict, then "Try other numbers for all three", then the table. The column heads stay
visible while scrolling: thumbnail, score and remove button on one line, the title on one line below
(cut with an ellipsis), then place and verdict. Row groups in this order: Each month (a stacked bar
of loan and running costs against the limit line), Cash you need, What to check, Price, The property. A
group "Location" follows when the household has places.

### Assumptions

"Your money" and "Financing" are open. Buying costs, Heating, Owning and renting, Market today and
Where you look are collapsed and show their key figure in the closed header.

## Where open feature work lands

Features outside the redesign keep their scope. Where their issue names a place in the old desk
("in the detail", "in Settings", "a toolbar entry", `web/src/Detail.tsx`, `web/src/App.tsx`), this
table says where that is now. It holds in either order: a feature built before a screen is
redesigned moves to this place when the screen is; one built after goes there directly.

| Feature | Place |
|---|---|
| Search, sort, filters, "Our view" | the bar above the shortlist: a search field that is always visible, "Filters · n" opening the panel, and "Sort" (`Changes.html`) |
| Upcoming viewings and deadlines | a button "Upcoming · n" in the shortlist's bar; the list by day is its own address, `#/upcoming` |
| "Who is using this device?" | a dismissible bar under the navigation, on every screen |
| Rating and everyone's view | the verdict card of a listing |
| Comments | Overview tab |
| Viewings and deadlines, viewing checklist, own photos and documents | Visit tab |
| Renovation budget | a field and a line in the Costs tab; a row under "Cash you need" in Compare |
| Plot plus house | block 3 of a plot's Costs tab; the planned living area is entered there, the building price comes from the assumptions |
| A plot's application deadline and duty to build | Property tab ("The plot"), and "What decides a plot"; the deadline also shows in the row and under Upcoming |
| Distances, travel times, nearby, flood zone, heritage | Location tab; distances and travel times also as a group "Location" in Compare |
| Estimated value, Mietspiegel choices, district bands, land value | Value tab |
| The same home on two portals | a notice on the Overview tab; "Also on …" in the header; linked rows leave the shortlist and the map |
| Placing a listing on the map by hand | placing mode on the shortlist's map; the button is in the list of listings without a point and on the Location tab |
| Saving all plots of an area | one more state of the popup and of the share screens: the area's name, its available plots, "Save N plots" |
| Reloading when the page becomes visible | no place of its own; it must keep the address, the open tab, the filters and a calculator's trial |

### A row of the shortlist

A row can carry a lot. Its lines, in this order, each left out when it has nothing to say:

1. the title;
2. place, kind and size;
3. price, the monthly cost for a purchase, and the price trend;
4. the first line of the shared note;
5. marks: "Both like" (or "Everyone likes"), one mark per person with initial and rating, the number
   of comments, and what comes next ("Viewing Sat 11:00", "Deadline in 3 days", "Offer 275.000 €,
   countered").

The score sits on the right. Marks never rely on colour alone.

### Settings and assumptions

What a feature's issue calls "Settings" is one of two pages now.

- **Assumptions** (`#/assumptions`): every figure the analysis uses. The building price per m² and
  its ancillary percentage go in a collapsed section "Building a house"; the construction price index
  goes in "Market today" with its suggestion.
- **Settings** (`#/settings`): everything else, as cards with a list of sections on the left from
  1100 px: This desk (sign-in, language, numbers and dates), People (with phone notifications),
  Places, Calendar, Rent indexes, Assistant, Other agents, Phone and browser (`Settings.html`,
  `PhoneSettings.html`). On a phone each card is a row that opens its own page.

## What needs the server

Shown in a mockup, but not returned by the server today. Each has its own issue; until it is built,
the desk leaves the element out.

- Offer amount, answer and counter-offer; the reason for passing (`Status`).
- "Since your last visit" and "No longer on the portal" (`Changes`).
- Named sets of assumptions (`Assumptions`).
- The table of units in a multi-family house (`MultiFamily`).
- "If you save now" on the Assumptions page (a score preview before saving).
- The visit card in `Status.html` is a sketch. Its fields are those of the viewings feature (kind,
  date, time, duration, note); it has no companion field, and the calendar is the feed under Settings.

## Accessibility

- Text contrast of at least 4.5:1 against its background; the tokens above meet it on `--paper` and
  `--sheet`.
- Every control is reachable and usable with the keyboard, with a visible focus ring (2 px `--ink`,
  2 px offset).
- Tabs, dialogs, popovers and the side panel follow the WAI-ARIA patterns: focus moves in, is
  trapped in a dialog, and returns to the opener on close; Escape closes.
- Bars and sparklines have a text equivalent next to them.
- Motion is limited to panel and dialog transitions and is off under `prefers-reduced-motion`.
