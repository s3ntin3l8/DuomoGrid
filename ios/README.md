# DuomoGrid for iPhone

The household's iOS app (SwiftUI, iOS 17+) for saving listings. It is installed from Xcode; there is no TestFlight or
App Store build.

- **Host app:** the desk from your own DuomoGrid server in a web view. The first launch shows a welcome screen, asks
  for the server's address and, for a server without a sign-in page, for its access token (`INGEST_TOKEN`); see
  [Connecting](#connecting). Behind a forward-auth proxy the app fetches the token itself once you have signed in on the
  paired origin. Address and token are kept in one
  Keychain item shared with the share extension through an App Group, and once present the token is handed to the desk
  as `localStorage["duomo.token"]` only on the paired server's origin, so the desk runs in bearer mode. A link that
  leaves the server opens in the browser.
- **Share extension:** in Safari (also on a baupilot.com plot page), the ImmoScout24 app or the Immowelt app, tap **Share → DuomoGrid**. In Safari the
  repo's unchanged `extension/extract.js` runs on the page that is already open. A link shared by a portal app is
  loaded in a visible web view first (decline cookies or solve a check there if the portal asks); the script runs once
  a second for up to 20 s. **Read now**, and afterwards **Read again**, runs it by hand.
- **The share sheet:** follows `docs/design/mockups/PhoneShare.html` and `PhoneShareQueued.html`, in the phone's light
  or dark setting. A saved listing shows its photo, facts, score, monthly cost and distance to your limit, as far as
  the server's answer and `GET /assumptions` give them, and **Open the listing** opens the app on it
  (`duomogrid://listing/<id>`, desk address `#/listing/<id>`). The desk has no such addresses yet (#172), so for now
  it opens without selecting the listing. A queued one shows how many are waiting and
  **Try now**. The colours are in `Shared/Sources/DuomoShared/Colors.xcassets`.
- **A listing that is gone:** when the page is a deactivated or deleted ImmoScout24 exposé, nothing is saved; the
  extension reports it with `POST /listings/offline` and says so. A report that fails is shown and not queued: share
  the link again.
- **A whole development area:** share a baupilot.com area page (`/<town>/<area>`) and the extension runs
  `duomoExtractArea` instead. The sheet shows the area's name and how many plots are available, with **Save N plots**
  and **Cancel**; nothing is saved before the press. All plots are put in the outbox first and then sent one after
  another, and the sheet ends with how many were saved, updated, waiting and refused. Closing the sheet stops the run;
  the plots not yet sent wait in the outbox. A 401 stops it too, and while the sheet is still open the unsent plots are
  dropped and counted as not sent: go to **Settings → This phone → Change connection**, then share the page again.
- **Outbox:** a save that fails because the phone is offline or the server answers 5xx (or redirects) waits in the App
  Group container and is sent when the app next comes to the front or on the next share. Saving is an upsert on the
  portal id, so a resend is safe. A 4xx (401 wrong token, 400, ...) is shown and never retried. If the listing cannot
  be written to the outbox either, the sheet says it was not saved.

## Connecting

An address typed without a scheme gets `https://`. **Continue** asks `GET /auth/session`, without the token and without
following a redirect. A server that names the mode `token` leads to the token screen; the mode `proxy`, a redirect, 401
or 403 means a sign-in page stands in front, and the desk opens for you to sign in. Anything else, or no answer within
15 seconds, keeps you on the screen with the reason. A typed token is checked with `POST /auth/pair`. Nothing is stored
before a check passes, and Cancel or Back drops a check that is under way.

**Scan a QR code** on the address screen reads the code the desk shows under **Settings → Phone and browser → Connect a
phone** (VisionKit's scanner, QR codes only). The iPhone's Camera app reads it too: it opens DuomoGrid, which owns the
`duomogrid` scheme, on the address screen. Either way the screen names the host and nothing is sent until
**Continue**, so a link from a website connects and replaces nothing by itself. A code from a server without a sign-in
page carries a one-time code, which **Continue** trades for the token at `POST /auth/claim`, following no redirect; it
is valid once and for five minutes. Editing the address drops the one-time code. The button is missing on a device
without the scanner (the Simulator, too). If the camera was refused, the screen says so and links to Settings.

**Settings → This phone → Change connection** on the desk, or **Connection** in the bar above it, opens the address
screen again. The desk's web data (name, language, theme, filters, sign-in)
is kept when the new address has the same origin, and deleted when it has another. If the paired server has a sign-in
page but does not hand out its token, **Enter a token instead** leads to the token screen.

## The bar above the desk

The desk has the full height. It tells the app where it is through the `duomoApp` message handler (`ready`, `gate`,
`changeConnection`, heard only from the main frame of the paired origin), and the app answers each `ready`, and again
when the outbox changes or the app comes to the front, with a `duomo:app` event: platform, version, server and how many
listings wait. The token is in neither. A bar with the server's name and **Connection** comes back while the desk's
Settings may be out of reach: on a sign-in card of the desk, on a page of another origin (the sign-in), while a notice
about a token that was not handed out is shown, when a loaded page has not said `ready` within five seconds (an older
server), and when a page is still loading after 15 seconds. A page that does not load at all is replaced by
**The server does not answer**, with **Try again** and **Change connection**.

The status bar takes its light or dark text from the desk's `theme-color` (`StatusBar.swift`), without overriding the
web view's colour scheme.

## Check the QR code (manual)

The tests cover the link and the claim, not the camera. On a phone, against a server without a sign-in page:

1. On the desk open **Settings → Phone and browser → Connect a phone**. In the app tap **Scan a QR code**, allow the
   camera and point it at the code: the address screen shows the host. Tap **Continue**: the desk opens.
2. Show a new code and scan it with the Camera app: DuomoGrid opens on the address screen. **Cancel** keeps the old
   pairing.
3. Scan any other QR code in the app: **This is not a DuomoGrid code.**
4. Turn the camera off for DuomoGrid in Settings and tap **Scan a QR code**: the sentence and **Open Settings** appear,
   and the address can still be typed.

## Photos and PDFs

On a listing's Visit tab the desk's file field opens the iOS menu: choose photos from the library, choose a file, or
take a photo. The camera asks for permission the first time (`NSCameraUsageDescription`); no photo library permission
is needed. **Open** on a PDF hands its path to the app (the `duomoPdf` message handler, heard only from the main frame
of the paired origin), which downloads it with the token, follows no redirect and shows it with Quick Look, where it
can also be shared. The downloaded file is deleted when the preview closes, and any left over at the next start.

## Export

**Settings → This desk → Export** hands the address to the app (the `duomoExport` message handler, heard only from the
main frame of the paired origin), which downloads the file with the token, follows no redirect and opens the share
sheet. The file is deleted when the sheet closes, and any left over at the next start.

## Language

The app and the share sheet are in English or German and follow the phone's language; there is no setting. The desk in
the web view keeps its own. The texts are in `Shared/Localizable.xcstrings`, which both targets bundle, and the local
network permission prompt in `Shared/InfoPlist.xcstrings`. A new text goes into the catalog with its German;
`LocalizationTests` fails for a key without it, and `DuomoGridUITests` launches the app in German. The page-reading
refusals of `extract.js` stay English there and are translated by their sentence (`Refusal`). The server's own detail
after a rejected save is shown as sent.

## Build

Needs a Mac with Xcode and [XcodeGen](https://github.com/yonaskolb/XcodeGen) (`brew install xcodegen`).
`DuomoGrid.xcodeproj` is generated and gitignored.

```sh
make ios-sync                 # from the repo root: copies extension/extract.js into ios/Resources/
cd ios && xcodegen
xcodebuild build test -project DuomoGrid.xcodeproj -scheme DuomoGrid \
  -destination 'platform=iOS Simulator,name=iPhone 17'
```

Every Xcode build copies the script again (the `SyncExtract` target). `ios/Resources/` is never edited.

## Install and pair on a phone (once)

1. On the iPhone, turn on **Settings → Privacy & Security → Developer Mode**.
2. Create `ios/Local.xcconfig` (gitignored) with your signing team. A free personal team works. Bundle ids are unique
   across Apple's accounts, so set your own too:

   ```
   DEVELOPMENT_TEAM = ABCDE12345
   DUOMO_BUNDLE_ID = com.yourname.duomogrid
   ```

   The team id is shown in Xcode under **Settings → Accounts**. The App Group becomes `group.<bundle id>`.
3. Run `xcodegen`, open `DuomoGrid.xcodeproj`, choose the phone and press **Run**. With a free team the install
   expires after seven days; run it again then (the pairing and the outbox stay).
4. Open **DuomoGrid**, tap **Get started**, enter the server's address (`duomogrid.example.org`) and tap
   **Continue**. A server without a sign-in page asks for its access token; type it and tap **Connect**. Behind a
   forward-auth proxy (such as Authentik) the desk opens at once: sign in, and the app fetches the token. If iOS asks
   for access to the local network, **Allow** it: without it, saves to a server at home fail and wait in the outbox.
   While the token has not been fetched yet, sharing shows that DuomoGrid is not signed
   in yet and does not queue listings.
5. Open an exposé in Safari or a portal app, tap **Share** and pick **DuomoGrid** (the first time it may be under
   **More**). The sheet shows **Saved to your shortlist** or **Updated on your shortlist**, why the page could not be
   read, or that the listing is **Kept on this phone**.

To pair again (a new token or server), go to the desk's **Settings → This phone → Change connection**.

## Check the bar above the desk (manual)

On a paired phone, in light and in dark mode, also with the desk's theme set to the other one:

1. **Normal start:** force-quit and open the app. No bar appears, not even for a moment, and the clock and battery are
   readable. **Settings → This phone** shows the server, the version and the waiting listings, and
   **Change connection** opens the address screen with the current address.
2. **Signed out** (a server behind a sign-in page): on the sign-in page, and on a sign-in card of the desk, the bar is
   there and **Connection** opens the address screen. After signing in it goes. With a wrong token the same holds.
3. **Server off:** stop the server and open the app: **The server does not answer** with the host name. **Change
   connection** opens the address screen; start the server and **Try again** shows the desk.
4. **Older server** (one whose desk has no "This phone" card): the bar appears about five seconds after the desk
   loaded.

## Check photos and PDFs (manual)

On a paired phone, open a listing in the app and go to its Visit tab:

1. Tap the file field, choose **Photo Library** and pick two photos: both are uploaded and appear.
2. Tap it again, choose **Take Photo**, allow the camera (the text names your own server) and take one: it is uploaded.
3. Tap it once more and cancel, from the menu and then from inside the camera and the library: nothing is added, and
   the field still opens afterwards.
4. Add a PDF and tap **Open** on it: it is shown in a preview with a share button. **Done** returns to the desk.

## Check a development area (manual)

The tests cover the reading and the saving, not the share sheet on a phone. On a phone that is paired, do each step
once from Safari, and step 1 also with the area link shared as text (from Notes), which loads the page in the sheet:

1. Open a development area page on baupilot.com and share it to **DuomoGrid**. The sheet shows the area's name, the
   number of available plots, **Save N plots** and **Cancel**; the desk has no new listing yet.
2. Tap **Cancel**: the sheet closes and nothing is saved.
3. Share again and tap **Save N plots**. The sheet counts up and ends with "N saved, 0 updated, 0 waiting, 0 refused",
   and the desk lists the plots. A second run reports them as updated.
4. Turn on aeroplane mode once the sheet shows **Save N plots**, then tap it: all are waiting. Turn it off and open
   DuomoGrid; they are sent.
5. Share again, tap **Save N plots** and swipe the sheet away before it finishes. Open DuomoGrid: every available plot
   is there.
6. Share one plot page and one exposé from another portal: each is saved without a press, as before.

The server must be https. Plain http is accepted only for `localhost` and `127.0.0.1`, for trying saves against a
server on the Mac from the Simulator. The desk stays blank there: the server's content security policy makes WebKit
upgrade the desk's own asset requests to https.
