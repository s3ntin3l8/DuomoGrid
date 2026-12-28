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

The values live as CSS custom properties in `web/src/tokens.css`. Components use the tokens, never
the raw values. The shared primitives that are built from them are in `web/src/ui/`. The dark values
apply under `data-theme="dark"`, which `web/src/theme.ts` sets. Print is always light.

There are two themes, light and dark, and neither is the main one. The device chooses under
Settings ("Appearance": System, Light, Dark; System is the default and follows
`prefers-color-scheme`). The choice is kept on the device, like the language. Every token has a
value in both; a component never names a theme.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#f3efe6` | `#16130f` | page background |
| `--sheet` | `#faf7f1` | `#1f1b16` | cards, bars, panels |
| `--sunk` | `#efe9dc` | `#110f0c` | group headers, quiet boxes |
| `--band` | `#1c1712` | `#2a251f` | the summary band of a Costs tab and the bar of picked listings |
| `--on-band` | `#faf7f1` | `#f1ebdf` | text on `--band` |
| `--ink` | `#1c1712` | `#f1ebdf` | text, primary buttons |
| `--muted` | `#5f574f` | `#a89e90` | secondary text |
| `--cedar` | `#9c4228` | `#e08a6c` | the one accent: main call to action, active tab, limit line |
| `--good` | `#21543a` | `#6cc494` | under the limit, price down, strong score |
| `--warn` | `#7a4f0e` | `#e0b25c` | check first, price up |
| `--bad` | `#8c2f2f` | `#ef8a80` | over the limit, errors, destructive buttons |
| `--info` | `#3d4c5c` | `#9fb4cc` | rentals, market notes |
| `--line` | `#d9d2c5` | `#3a342b` | card borders |
| `--line-strong` | `#cfc7b9` | `#51493e` | button and chip borders |
| `--line-field` | `#8c8375` | `#857b6d` | the border of a text field, checkbox or switch: at least 3:1 against `--sheet`, because the border is all that marks a field |
| `--line-soft` | `#e3dccf` | `#2a251f` | row separators |
| `--on-solid` | `#faf7f1` | `#16130f` | text on `--ink`, `--cedar`, `--good`, `--warn`, `--bad` and `--info` fills |
| `--track` | `#e4ddd0` | `#2e2922` | the empty part of a bar or ring, and a loading placeholder |
| `--bar-second` | `#b9a98f` | `#7d705c` | the second part of a stacked bar (running costs) |
| `--good-soft` | `#e3ede6` | `#1c2e24` | background of a good tag or notice |
| `--warn-soft` | `#f6ead9` | `#33290f` | background of a warn tag or notice |
| `--bad-soft` | `#f6e4e1` | `#3a1e1c` | background of an error notice |
| `--info-soft` | `#e8edf1` | `#1e2731` | background of an info tag or notice |
| `--scrim` | `#1c1712` | `#000000` | what covers a screen behind a dialog or the photo viewer, thinned where used |
| `--print-ink` | `#000000` | `#000000` | text and rules of the printed summary |
| `--print-paper` | `#ffffff` | `#ffffff` | the page of the printed summary |
| `--qr-ink` | `#000000` | `#000000` | the dark modules of the QR code |
| `--qr-paper` | `#ffffff` | `#ffffff` | the ground of the QR code and its quiet zone |

In the dark theme a filled button is light with dark text, so `--on-solid` turns dark. The summary
band does not turn light; it has its own pair. Every text colour is at least 4.5:1 on `--paper`,
`--sheet` and `--sunk` in both themes, and `--on-solid` is at least 4.5:1 on every fill; a test
checks this from `tokens.css`. The map uses a dark style in the dark theme. Photos are never
dimmed. `DetailDark.html`, `MainDark.html` and `PhoneListDark.html` show the dark theme; every
other mockup is drawn in the light one.

Other colours in the mockups are stand-ins and get no token: the flat blocks in place of photos
(`#cdbfa8` and similar) and the drawn map (`#e6e0d2` ground, green and white shapes). The desk shows
real photos and the real map there.

- **Type:** Inter for text and controls, Source Serif 4 for page titles, card titles and large
  figures. The redesign bundles both with the desk, so nothing is loaded from another host (the mockups load
  them from Google Fonts; the desk today uses system fonts). Figures use tabular numbers.
  Body 15 px, secondary 13 px, labels 12 px uppercase with letter spacing, page title 32 px.
- **Shape:** cards 12 px radius with a 1 px border and no shadow. Controls 8 px. Chips and the toast
  are pills. Only things that float without a scrim have a shadow (popover, menu, toast): one
  shadow, `0 12px 32px` of black at 22 % in the light theme and 50 % in the dark one. A dialog or
  panel over a scrim has none.
- **Space:** a 4 px scale (4, 8, 12, 16, 24, 32, 48).
- **Touch:** every control is at least 44 px high, on a desktop too.
- **Score colours:** `--good`, `--cedar`, `--warn` and `--bad` from best to worst, on the verdict
  bands the analysis already uses (`WORTH_A_LOOK` in `src/domain/analyze.ts` is the lower edge of
  cedar). A score is always shown with its number and verdict words, never by colour alone.
- **Numbers and dates:** always through `web/src/format.ts`. The format is a setting of the device
  under Settings ("Numbers and dates"): English (`€289,000`, `3.6%`, `14 Dec 2026`), which is what
  the desk does today and the default, or German (`289.000 €`, `3,6 %`, `14.12.2026`), which is
  what the mockups show. It changes how figures are written, never the language of the interface.

## Icon

A two-by-two grid of tiles whose top half is a dome, with one tile in terracotta. Two drawings in
`design/icon/` are the only source; `make icons` writes the favicon and every PNG from them.

| Drawing | Used for |
|---|---|
| `icon.svg` | 32 px and up: the desk's touch icon, the extension at 32, 48 and 128 px (corners rounded at 22 % of the side), both apps |
| `icon-small.svg` | Below 32 px and the browser tab: wider gaps, larger tiles, its own rounded corners |

Its three colours belong to the icon, not to the tokens: ground `#1c1712`, tiles `#f3efe6`, the one
tile `#d9694a`. The Android launcher icon (`android/app/src/main/res/drawable/ic_launcher_*.xml`) repeats
the paths by hand, so change it together with `icon.svg`.

## Language

The interface is in English or German. The mockups show the English text; it is the reference for
what a label says, and the German text says the same thing.

- **Setting:** "Language" under Settings, with English and Deutsch, kept on the device next to
  "Numbers and dates". English is the default. The two settings are independent.
- **Every visible text** in the desk comes from the message catalog (`web/src/i18n/`, a folder the redesign adds), in both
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
| phone | under 760 px | bottom bar: Shortlist, Map, Compare, Ask, Settings | `PhoneList.html` |
| medium | 760 to 1199 px | rail on the left: Shortlist, Compare, Ask, Settings | `FoldList.html` (an unfolded foldable) |
| desktop | 1200 px and wider | top bar: Shortlist, Compare, Assumptions as words; on the right "Ask the assistant" and Settings as icons (name on hover) | `Main.html` |

The navigation's ask entry depends on the width. On a phone it opens the full page `#/ask`. From 760 px
a plain click opens the assistant's panel over the current screen, and a second one closes it: from
1200 px the panel stands beside the page (below 1360 px the shortlist's list then takes its 370 px column,
so the map stays usable), below that it lies over it. From 1200 px the ask entry is
outlined, and marked like the current page while the panel is open. It asks about the listing on a
listing page, the compared listings on Compare, and otherwise all saved listings. A click with Ctrl,
Cmd, Shift or the middle button still opens the full page.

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
| Earlier conversations | `#/ask/history` | none; a single column of days |
| Assistant, side panel | over every screen but `#/ask` and `#/ask/history`, from a listing's or Compare's button or, from 760 px, the navigation | `DetailAsk`, `PhoneDetailAsk` |
| Settings | `#/settings` | `Settings`, `PhoneSettings` |
| Upcoming | `#/upcoming` | none; a single column of days |
| Saved, loading, failed | every screen | `States` |
| The dark theme | every screen | `DetailDark`, `MainDark`, `PhoneListDark` |
| Sign-in | before anything else | `Gate`, `PhoneGate` |
| Viewer, dialog, banners | over a screen | `Overlays` |
| Print summary | print of a listing | `Print` |
| Extension popup | `extension/popup.html` | `Save` |
| Share screen of the apps | native | `PhoneShare`, `PhoneShareQueued` |
| First connection of the Android app: welcome, server address, access token | native | none; `sheet` ground, serif titles, the `ink` button at the bottom, quiet outline buttons |
| First connection of the iOS app: welcome, server address, access token | native | none; `sheet` ground, serif titles, the `ink` button at the bottom, quiet outline buttons |

### A listing

A header (kind, title, one line of facts), the photo, and a **verdict card**: score ring with the
verdict in words, four figures (price, per m², each month, cash to close), the status buttons, and
"Draft questions for the agent" as the one cedar button, which
opens that section of the Visit tab.

Below it eight tabs, in this order, with short names so they fit one line on a desktop. The tab is
part of the address. On a phone the tabs scroll sideways as pills.

| Tab | Holds |
|---|---|
| **Overview** | the reasons behind the verdict, the maximum offer, the shared notes, the comments, a notice when this may be the same home as another saved one |
| **Costs** | the calculator: buying costs, financing, running costs; a renovation budget as its own line; for a plot, "Plot plus house" |
| **Property** | facts, energy, the form to correct them; for a plot the application deadline and the duty to build |
| **Seller's text** | the description and what was read from it |
| **Visit** | viewings and deadlines, the questions for the agent and the draft message, the viewing checklist, the household's own photos and documents |
| **Location** | the listing on a map, distances and travel times to the household's places, what is nearby, the land value (below the map), flood zone, heritage protection |
| **Value** | the estimated value with its methods and inputs (including a Mietspiegel), saved listings like it, the district sale band, rent against buying |
| **History** | price history and observations |

The verdict card also carries the rating (Like, Unsure, No) with everyone's view, under the four
figures, and the next viewing or deadline next to the status buttons. A listing linked to the same
home on another portal says "Also on Immowelt" with that price in the header.

The Costs tab is a calculator: a dark summary band, then numbered blocks "1 · Buying costs",
"2 · Financing" (equity, interest, repayment in the first year), "3 · Running costs", and what the
loan looks like after the fixed period. Changing a figure recalculates in the browser.

Rentals, plots and multi-family houses use the same frame with their own figures and blocks
(`Rent`, `Plot`, `MultiFamily`).

In the Property tab's correction form, a field whose fact the user corrected has a line under it,
"Corrected by you. The portal says {value}." (or "The portal states none."), with the value written
as the form writes it, and a quiet button "Use the portal's value" (it empties the field when the
portal states none). The button saves that one field at once, leaves what is typed in the others, and
the toast offers Undo. The line goes when the portal and the field agree again. The map point has no
line.

### Compare

A one-sentence verdict, then "Try other numbers for all", then the table. The column heads stay
visible while scrolling: thumbnail, score and remove button on one line, the title on one line below
(cut with an ellipsis), then place and verdict. Row groups in this order: Each month (a stacked bar
of loan and running costs against the limit line), Cash you need, What to check, Price, The property. A
group "Location" follows when the household has places.

### The assistant's full page

From 1200 px a conversation column (at most 760 px, centred) and a 320 px column with "Talking about"
(the scope as radios), "Try asking" and "Start a new conversation". Below, one column, with a "+" (new
conversation) on the right of the heading. The scopes are this listing, the compared listings and all
saved listings; the mockup's "Open listings" and "Choose from the shortlist" do not exist.

A clock button "Earlier conversations" stands left of the "+", from 1200 px beside "Start a new
conversation", and in the head of the side panel. It opens the full-page list.

An empty conversation shows, near the field, the serif line "What would you like to know?", the sentence
that every figure comes from the calculator, and below 1200 px the suggestions as full-width lines, each
with a small accent icon, a hairline between them and no box. The model line is shown only here. Once
there is a message the heading is the scope's name (the listing's title, cut with an ellipsis, "Compared
listings", or "Ask"), stays in place while the conversation scrolls under it, and the suggestions are
behind the light-bulb button.

The field is one card with a strong hairline and a large radius, the same in the panel. The text is 16 px
and grows from one line to six, then scrolls. Below it: the scope as a small pill select (not from 1200 px
on the full page), the light bulb, and a round solid send button with an arrow up, dimmed while the field
is empty. Enter sends and Shift+Enter starts a line where the pointer is fine; on a touch device Enter
starts a line. Below 760 px the bottom navigation is hidden while the on-screen keyboard is open, and the
field sits on the keyboard.

A question is a dark bubble on the right. An answer is plain text on the page without a bubble, with the
tools it used on one line under it; it may hold bold, italic, lists, inline code and headings (as bold
lines). A link, an image, a table or HTML stays plain text. While an answer is on its way, three dots and
"Working it out…" stand in its place (still under reduced motion) and the send button stops the request:
the question leaves the log and is in the field again.

### Earlier conversations

"Conversations", grouped by the day in Berlin: Today, Yesterday, Last week, then months (with the year
when it is not this one). An entry has its first question in bold and under it what it was about and the
time; a hairline between entries, no boxes. Its menu has "Delete", confirmed in a dialog; deleting the
open one starts a new one. Choosing an entry goes back to `#/ask` with that conversation, about the
listings it had that are still saved (else all saved listings). An answer that came with proposals shows
"This answer had a proposal. Ask again to get a new one." instead of cards.

Placeholders, a failed card with "Try again", and before the first question a sentence that
conversations appear here. Without a known person the list shows the choice of names; with one, a quiet
line at the end says that anybody who can open the desk could choose it. The bottom navigation marks
"Ask".

### Assumptions

The sections are Your money, Financing, Buying costs, Heating, Owning and renting, Building a house,
Market today and Where you look. From 1100 px every section is an open card, with a sticky list of
the sections on the left, as in Settings; each entry shows the section's key figure under its name
and links to `#/assumptions/<section>`. Below 1100 px the sections are collapsible: "Your money" and
"Financing" are open, the others show their key figure in the closed header.

### A proposal of the assistant

The assistant never writes. An answer that proposes changes to a listing has one card per listing under
it, in the side panel and on the full page. The card names the listing and has one row per field: a
checked box with the field's name, the value now, the new value, and where it comes from ("from the
listing", "from the description", "you said") with the note. Names and units are those of the forms,
and an empty value reads "empty". A row whose value has changed since the proposal says so and starts
unchecked; latitude and longitude are checked together.

"Apply" saves only the checked fields, in one request, and is disabled when none is checked; after a
failed save it reads "Retry" and the card stays. "Dismiss" closes it. Afterwards one line says what
happened ("3 values saved", "Dismissed"). The toast's Undo puts the earlier values back; it is left
out when an approximate map point would come back as an exact one. The cards belong to the
conversation: closing the panel keeps them, "Start a new conversation" removes them.

A proposed viewing or deadline has its own card, after the cards for the listing's fields, with the
same frame and buttons. A new entry is headed "Proposed viewing for {title}" (or deadline, or entry)
and shows its title if it has one, the date and time as on the Visit tab, the duration or "all day",
the note, and where it comes from with the assistant's note; one that starts in the past says "This is
in the past." and can still be applied. A changed entry shows only what changes, each with its value
now and the new value. A value that has changed since the proposal is shown with what the proposal
expected, also when the proposal leaves it alone, and "Apply" sends only what the proposal changes.
An entry or a listing that is gone leaves only "Dismiss". Undo removes an added entry and puts a
changed one's earlier fields back.

Proposed answers to the viewing checklist have their own card, after the viewings, headed "Proposed
checklist answers for {title}". It has one row per answer and per new entry: a checked box with the
question as the checklist words it, the state and note now, the new state and note, and where it comes
from. New entries come last under "New entries" and have no "now". A row whose answer has changed
since the proposal says so and starts unchecked, and so does one with an answer on the Visit tab that
is not saved yet; an own entry that was deleted cannot be checked. The card reads the checklist; a
failed read shows the compact failed card with "Try again" and disables "Apply", while the Visit tab
keeps a list it already has without a notice. "Apply" sends the checked rows in one request, and Undo
puts the saved answers back and removes the added entries, also in one; an answer that was typed over
and not saved returns as unsaved. A listing that is gone leaves only "Dismiss".

"Plan a viewing" is a starter for a listing. "Fill in the value estimate" is the first starter for a listing for sale, and a button under the
Value tab's methods while one of them lists missing figures. "Fill in my viewing notes" is the last
starter for a listing, and a quiet button on the Visit tab's checklist. Either button opens the panel
and asks, and is hidden while no AI model is set up.

### First start in the apps

No mockup. Only inside the Android or iOS app, a full-screen introduction lies over the desk once
the desk and the people have loaded: the paper ground, a serif title, a solid button at the
bottom, two progress dots, at most 440 px wide and centred on wider screens.

1. **Who is using this phone?** "Your ratings and comments carry this name." The household's names
   as chips, a field "Or add a name" (a refusal is said at the field), **Continue** and a quiet
   **Skip**. Left out, with the dots, when the sign-in or the device already says who it is.
   After Skip the bar that asks the same question stays closed until the next start.
2. **Save your first listing.** Three numbered steps (open a listing in the portal's app or the
   browser; tap Share; pick DuomoGrid), on iOS also that it may be under "More" the first time,
   and a small drawing of a share sheet with DuomoGrid marked. **Open my shortlist**.

It shows once per phone (`duomo.introduced`, written when it is closed by any way), also to people
connected before it existed. It opens by itself only when the desk starts at the shortlist, so a
start at a listing from the share sheet leaves it for the next one. Back, and Escape, go one step
back and close it from the first. "Show the introduction again" on This phone opens it with both
steps and the current person chosen.

## Saving and feedback

A change is confirmed in one way everywhere (`States.html`).

- **Saves at once:** a control that is valid by itself: the status, a rating, a checklist answer, a
  switch, a segmented choice, the language. The control shows the new value
  immediately, the request runs, and a toast says "Saved" with **Undo**. If the request fails the
  control goes back to the value the server holds and the toast says "Could not save" with
  **Retry**. The theme is the exception: the whole screen shows the change at once, so it has no
  toast. When saves overlap, their requests go out in order and only the newest one decides
  what the control shows and which toast appears. The viewing checklist is another exception: reception at
  a viewing may be poor, so a failed answer stays on screen, marked "Not saved", with **Retry**.
- **Saves on Enter or on leaving the field:** a text or number field of a setting or an assumption,
  and the shared note, only if it changed and is valid. Same toast.
- **Keeps a button:** anything valid only as a whole or that sends something: the "Correct" form, a
  comment, an offer, the assistant's settings, a new place or person. After the button, the same
  toast without Undo where undoing is impossible.
- **Never toasts:** a trial in a calculator (principle 4), filters, sorting, the open tab, the
  picked listings.
- **Confirms first:** removing a listing, a photo, a document, a person or a place opens a dialog
  that names the thing; then the toast.

**The toast:** one at a time, bottom centre, above the bottom bar on a phone; a pill on `--sheet`
with the floating shadow, an icon, the message and one text action; at most 22rem wide from 760 px,
full width less the margins below. Success closes after 4 seconds, failure after 8 and is announced
assertively; the timer stops while the pointer or the focus is on it. A failure toast is not red:
the icon and the words carry it. There are no "Saved" lines next to a section and no
unsaved-changes bars.

## Loading, empty and failed

Every screen has four states, and the frame (navigation, title, tabs, the bar above a list) is the
same in all of them, so nothing jumps when the data arrives.

- **Loading:** placeholders in `--track`, the size and shape of what they stand for: rows in the
  shortlist, the verdict card and tab row of a listing, columns in Compare, fields in Assumptions.
  A light sweep moves across them. They appear only if the wait passes 150 ms, and screens already
  shown once draw their last data while they reload.
- **Empty:** says what is missing and the one next step (`Empty.html`).
- **Failed:** a card in place of the content: what did not load, that saved data is safe, and "Try
  again" (`States.html`, D). A part that fails inside a screen (the map, the assistant, a market
  figure) fails in its own box and leaves the rest usable.
- **Waiting on an action:** the button that started it shows a spinner in place of its icon and is
  disabled; its width does not change.

## Motion

Short and functional. Every animation is a named custom property in `tokens.css`
(`--motion-overlay-in`, `--motion-pop-in`, `--motion-panel-in`, `--motion-sheet-in`,
`--motion-shimmer` and their `-out` partners), and one `prefers-reduced-motion` block sets them all
to `none`. A component never writes a duration of its own.

| What | Motion |
|---|---|
| scrim, dialog | fade, 150 ms in, 120 ms out |
| popover, menu, toast | fade and a 4 px rise, 160 ms in, 110 ms out |
| side panel (assistant, filters) | slides in from the right, 220 ms in, 160 ms out |
| bottom sheet on a phone | rises from the bottom, 220 ms in, 160 ms out |
| tab change, route change | cross-fade, 150 ms; no slide |
| a figure that a calculator changes | no animation: the number changes at once |
| a button being pressed | scales to 98 % |
| loading placeholder | a sweep every 1.6 s |

Entering eases out (`cubic-bezier(0.22, 1, 0.36, 1)`); leaving eases in. Interaction never changes
the size of a card: a result that arrives later fills space that was already there.

## Overlays and the back button

- One dialog component serves the confirm dialog, the photo viewer and the forms; one panel
  component serves the assistant and the filters. Below 760 px a dialog is a bottom sheet with
  full-width buttons and a panel is a full-height page with a back button. The same component is
  restyled by width; a second one is never swapped in.
- **Back closes the top overlay.** Opening an overlay adds one history entry; the browser's or the
  phone's back button closes it and leaves the screen underneath as it was. Closing it another way
  (Escape, the close button, the scrim) removes that entry again. With two overlays open, back
  closes the upper one only. This matters most in the Android app, where back would otherwise
  leave the listing.
- The photo viewer and the assistant panel are part of the address (`?photo=3`, `?ask=1`), so a
  link opens them and a reload keeps them. An unknown value leaves them closed.
- Focus moves into an overlay, stays inside a dialog, and returns to the control that opened it.
- On Android the app answers a few moments with a short vibration: a listing saved from the share
  screen, a removal confirmed. Never an ordinary tap.

## How the design is checked

- **Tests on the tokens:** contrast of every text colour on every surface in both themes; every
  `--motion-*` property is `none` under reduced motion; no colour value and no `box-shadow` outside
  `tokens.css`.
- **A visual check:** `visual/scenes.json` names every screen and state. `make visual-check ROUTES=<scenes>`
  renders them on the merge base and the working tree at 390, 880 and 1360 px, against a synthetic demo
  (`make demo`), and `.github/workflows/visual.yml` comments the differences on a pull request without
  blocking it. A few scenes also render dark, and a few in German.
  German is longer and the dark theme hides different mistakes, so a screen is not done
  until it has been looked at in both themes and both languages.
- A screen is checked with the keyboard alone and at 200 % zoom before it is called done.

## Shared with pocket

DuomoGrid has its own look (paper ground, serif titles, one accent, bordered cards). It shares
these with pocket on purpose, so both apps behave alike in the hand: the widths (760 and 1200 px),
44 px controls, tabular figures, flat surfaces with one floating shadow, the save rule and its
toast, the motion timings, back closing an overlay, a settings page as
one scrolling page with a list of its sections, and colour only where it states a fact.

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
| Estimated value, Mietspiegel choices, district bands | Value tab |
| Land value | Location tab, below the map |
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
  its ancillary percentage go in the section "Building a house"; the construction price index
  goes in "Market today" with its suggestion. From 1100 px the page is cards beside a list of
  sections, like Settings.
- **Settings** (`#/settings`): everything else, as cards with a list of sections on the left from
  1100 px: This phone (only inside the Android or iOS app: Server, Used by with "Change" leading to
  People, Waiting to be sent, App version, and a quiet "Change connection"; a row the app has not
  reported is left out, and This desk then does not offer to forget the token; and "Show the
  introduction again"), This desk (sign-in, language, numbers and dates), People (with phone notifications),
  Places, Calendar, Rent indexes, Assistant, Other agents, Phone and browser (`Settings.html`,
  `PhoneSettings.html`). On a phone each card is a row that opens its own page.
- **Connect a phone** (no mockup): the card Phone and browser ends with a quiet button. It opens a
  dialog with one sentence (scan it in the DuomoGrid app), the QR code, and the server's address
  as text in a sunk box. The code is `--qr-ink` on `--qr-paper`, dark on white in both themes,
  with a quiet zone of four modules, at most 280px wide. In token mode a line under it says that
  it works once and for five minutes; once expired, the code gives way to a sentence and
  **New code**. A desk that is not on https says that the apps need an https address and shows
  no code.

## What needs the server

Shown in a mockup, but not returned by the server today. Each has its own issue; until it is built,
the desk leaves the element out.

- A viewing or deadline has a kind, a date, a time, a duration and a note, as `Status.html` draws
  them; these come with the viewings feature. There is no separate field for who comes along: that
  goes in the note. The calendar is the feed under Settings, not a button on the card.

### A listing that has left the portal

Decided by the repository owner on 2026-12-27.

1. **Where the signal comes from: both.** The extension and the apps report it when the user opens a
   saved link and the portal says the listing is gone, and the user can set or clear it by hand,
   because a report only happens for a page somebody opens and an automatic one can miss or be wrong.
   The page must be recognised positively (a bot check, a sign-in page or a failed load never counts
   as offline). A server-side check of the portal is not an option, because the server never fetches
   a portal page.
2. **What is stored: a nullable `offlineSince` on the listing**, cleared by the next successful save
   of the same listing, because a listing that can be saved again is evidently on the portal. The
   first report sets the date and a later one does not move it, because the date says since when the
   listing has been gone, not when it was last looked for.
3. **What it changes:**
   - **The default list:** it stays, marked, because the saved copy is still useful and only the user
     moves it to Passed.
   - **The map:** it stays, because the home is still where it was and the saved copy is still in use.
   - **The cohort medians:** it stays in them, because its last asking price is still a real one.

### Units of a multi-family house

Decided by the repository owner on 2026-12-27.

- **Where the units come from: both.** The language model proposes units from the seller's text, shown
  as "from the seller's text", and the user can correct them and add their own; a corrected unit is
  never overwritten by a later extraction. Reason: the portals rarely list units as fields, and what a
  model reads from free text can be wrong or incomplete.
- **Where they are stored: a JSON column on the listing**, holding
  `{ label, areaM2, coldRentEur | null }` per unit, plus marks for a vacant and a corrected unit.
  Reason: the units are only read and written together with the listing, so a table brings nothing.
- **What the analysis does with them: the sum of the unit rents replaces the listing's rent only when
  every unit has a stated rent**; otherwise the listing's own figure stays and the table says what is
  missing. Reason: a sum over only some of the units would understate what the house brings in.
- **How an empty unit is counted: as no rent today**, and it is shown as vacant; a unit with an unknown
  rent is "not stated", never `0`. Reason: an empty unit is a known fact about today's income, while an
  unknown rent is not. The "Vacancy allowance" line in the `MultiFamily` mockup is therefore not built:
  the empty unit's rent is already missing from what comes in, so an allowance would count it twice.

### A rental's rent range

Decided by the repository owner on 2026-12-27.

- **Source:** the owner's rent index (`docs/rent-index.md`) where one covers the listing, because it is
  the only candidate that is both local and current. The range is its `spread` around the result. The
  census figure is one average of contracts from 2022 and not a range, and a handful of saved rentals is
  not a district.
- **Label:** "local comparative rent", as in "local comparative rent 10.50 to 13.00"; in German
  "ortsübliche Vergleichsmiete 10,50 bis 13,00". Never "district": the range is for a home like this
  one, not for the district.
- **Left out:** without an index that covers the listing, or without a `spread`, the line is left out
  and the card shows the living area there, as it does today. An unknown range is never shown as `0`.
  The same applies to a borrowed index (it is not local), an expired one (it is not current) and a
  calculation with no result.

## Accessibility

- Text contrast of at least 4.5:1 against its background; the tokens above meet it on `--paper` and
  `--sheet`.
- Every control is reachable and usable with the keyboard, with a visible focus ring (2 px `--ink`,
  2 px offset).
- Tabs, dialogs, popovers and the side panel follow the WAI-ARIA patterns: focus moves in, is
  trapped in a dialog, and returns to the opener on close; Escape closes.
- Bars and sparklines have a text equivalent next to them.
- Motion follows the section "Motion" and is off under `prefers-reduced-motion`.
- Under `prefers-contrast: more` borders use `--ink`; in forced colours nothing relies on a
  background colour alone.

## Known deviations

Where the mockups or the code do not follow this file. Each entry names why it is left; remove it when it
no longer holds.

- `Changes.html` draws no map pin for the listing that is no longer on the portal; the listing keeps its
  pin. Left for the same reason as the other mockup differences: the mockup is a drawing, and "A listing that
  has left the portal" decides.
- `Rent.html` writes "district 10,50 to 13,00" and "Inside the district range". Left for the same reason:
  "A rental's rent range" decides, and a rental is not scored.
- The mockups draw field borders in `#b9b0a1`, which is below 3:1. Left: the mockups are drawings, and the
  desk uses `--line-field`.
- Some small buttons in the mockups are 36 or 40 px high. Left for the same reason; the desk's are 44 px.
- The mockups write text on filled buttons as `#ffffff` in places. Left for the same reason; the desk uses
  `--on-solid`.
- `PhoneCompare.html` predates the group "Location"; `Compare.html` shows it. Left: one mockup of the
  group is enough to build from.
- Only three mockups show the dark theme and none shows German. Left: the visual check renders every
  screen in both.
- In the German desk the flags, score notes and verdicts are English. Left until the analysis gives them a
  code to translate from (issue #196).
- On a phone, a listing that is still loading has nothing to focus: the listing hides the bottom bar and its
  back button arrives with it. Left: the wait is short, and a read that fails shows "Try again".
