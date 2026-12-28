# DuomoGrid for Android

The household's Android app for saving listings. It is sideloaded; there is no Play Store build.

- **Host:** the desk from your own DuomoGrid server in a WebView. The first launch connects the app: a welcome screen,
  the server address (`https://` is added when you leave it out), and the access token (`INGEST_TOKEN`) only when the
  server has no sign-in page. Both are checked against the server before anything is stored. Behind a sign-in proxy,
  signing in to the desk lets the app fetch the token itself via `POST /auth/pair`. The token is stored with
  `EncryptedSharedPreferences` under an Android Keystore key, and handed to the desk as `localStorage["duomo.token"]`
  only on the paired server's origin, so the desk runs in bearer mode. Links that leave the server from the desk open
  in the browser; redirects and pages on a sign-in site stay in the app.
- **QR code:** the server step has **Scan a QR code** for the code the desk shows under **Settings**, **Phone and
  browser**, **Connect a phone**. It uses Google's code scanner, so the app has no camera permission; without Play
  services, or when the scanner cannot be loaded, the screen says so and the address is typed. A scan only fills the
  step with the server's address and host name: **Continue** is what contacts it. On a server without a sign-in page
  the code also holds a one-time code (valid once, for five minutes), which **Continue** trades for the token with
  `POST /auth/claim`, without following a redirect. Changing the address drops it. It is not kept across a recreation
  of the screen; scan again then. The app has no intent filter for `duomogrid://pair`, so a link from elsewhere does
  nothing. The scanner library's usage reporting and its network-state permission are removed in the manifest.
- **Connection:** the desk has the full height. The app answers its `duomoApp` listener, so that Settings shows the
  card **This phone** (app version, server, listings waiting) with **Change connection**. A bar with the server's name
  and **Connection** is above the desk only when that card may be out of reach: on a sign-in card or page, with a
  notice about the token, with a WebView without message listeners, with a server too old to report itself (after 5 s),
  or when a page is still loading after 15 s. When the page does not load at all, or its certificate is refused, the
  app shows **The server does not answer** with **Try again** and **Change connection**.
- **Your files:** the desk's file input opens the system picker (one or several files) together with the camera app,
  which writes into the app's cache; the app has no camera permission. A WebView cannot show a PDF, so **Open** on a
  document downloads it from the paired server with the token and hands it to a PDF app on the phone. Both work only
  for pages of the paired server. **Settings → This desk → Export** works the same way: the app downloads the CSV or JSON
  file and opens the share sheet. Cached files older than a day are deleted when the app starts.
- **Share target:** in the ImmoScout24 app, the Immowelt app or Chrome (also on a baupilot.com plot page), tap **Share → DuomoGrid**. The app takes the
  first `http(s)://` link from the shared text, opens it in a visible WebView (decline cookies or solve a slider there
  if the portal asks), runs the repo's unchanged `extension/extract.js` once a second for up to 20 s, and saves the
  listing with `POST /listings`. A page without any price, rent, area, plot or rooms (a bot check) is never saved;
  tap **Read again** once the exposé shows.
- **A listing that is gone:** when a shared ImmoScout24 link leads to a deactivated or deleted exposé, nothing is
  saved; the app reports it with `POST /listings/offline` and says so. A report that fails is shown and not queued:
  share the link again.
- **A whole development area:** share a baupilot.com area page (`/<town>/<area>`) and the app runs
  `duomoExtractArea` instead. The sheet shows the area's name and how many plots are available, with **Save N plots**;
  nothing is saved before the press, and **Cancel** closes. The plots are sent one after another, and the sheet ends
  with how many were saved, updated, waiting and refused. A 401 stops the run. Leaving the screen stops it too; the
  plots not yet sent wait in the outbox.
- **Share sheet:** a sheet over the page says what happened: reading, saved (with the score, the monthly cost and
  the distance to your limit, **Open the listing** and **Back to the portal**), kept on this phone (**Try now**) or
  not readable. The limit comes from `GET /assumptions`; the photo from the portal's image host. It follows the
  phone's light or dark setting, and a successful save vibrates shortly (Android 11 and newer).
- **Language:** the app's own screens are German on a German phone and English otherwise; there is no setting, and
  the desk keeps its own. A new text goes into `values/strings.xml` and `values-de/strings.xml`; lint fails without
  the German one.
- **Outbox:** a save that fails because the phone is offline or the server answers 5xx waits in app storage and is
  sent on the next launch or share. Saving is an upsert on the portal id, so a resend is safe. A 401 (wrong token),
  400 or other 4xx is shown and not retried.

## Build

Needs JDK 17 or newer (CI uses 21) and the Android SDK with platform 35. Point Gradle at the SDK with `ANDROID_HOME`
or a gitignored `android/local.properties` (`sdk.dir=/path/to/Android/Sdk`).

```sh
cd android
./gradlew lint testDebugUnitTest assembleDebug
```

The build copies `extension/extract.js` into `app/src/main/assets/` first (`copyExtract`, a dependency of
`preBuild`); `make android-sync` from the repo root does the same copy. The copy is gitignored, and CI fails if it
differs from `extension/extract.js`. CI also uploads the debug APK as the `duomogrid-android-debug` artefact.

`assembleRelease` needs a signing key in `KEYSTORE_FILE`, `KEYSTORE_PASSWORD`, `KEY_ALIAS` and `KEY_PASSWORD`, and
fails without them; it never falls back to the debug key.

## Install on a phone

1. On the phone, enable developer options and USB debugging, connect it, and run
   `adb install -r app/build/outputs/apk/debug/app-debug.apk`. Or download the APK artefact from a CI run, copy it to
   the phone and open it (allow installing from that app when Android asks).
2. Open **DuomoGrid**, tap **Get started**, enter the address you open in the browser, without a path
   (`duomogrid.example.org`), and tap **Continue**. Without a sign-in page the app asks for the access token; enter it
   and tap **Connect**. With one, the desk opens and you sign in there.
   Or tap **Scan a QR code** on the address step, scan the code from the desk's **Connect a phone**, and tap
   **Continue**; no token has to be typed.
3. Share an exposé from the ImmoScout24 app, the Immowelt app or Chrome and pick **DuomoGrid**. The sheet shows
   **Saved to your shortlist** (or **Updated on your shortlist**) with the listing, the reason the page could not be
   read, or that the listing is kept on this phone.

To connect again (a new token or server), open the desk's **Settings**, **This phone**, **Change connection** (or tap
**Connection** where the bar is shown). **Cancel** or the back button returns to the
desk and changes nothing. The desk's name, language, theme, filters and sign-in are deleted only when you connect to
another server. A debug APK signed on another machine cannot
update an installed one; uninstall it first (this deletes the pairing and the outbox).

The server must be https. Plain http is only accepted for `localhost`, `127.0.0.1` and the emulator's host
`10.0.2.2`, for testing.

## Check a development area (manual)

CI starts no device, and the fixture test below only covers the reading. On a phone that is paired:

1. Open a development area page on baupilot.com in Chrome and share it to **DuomoGrid**. The sheet shows the area's
   name, the number of available plots and **Save N plots**; the desk has no new listing yet.
2. Tap **Cancel**: the screen closes and nothing is saved.
3. Share again and tap **Save N plots**. The sheet counts up and ends with "N saved, 0 updated, 0 waiting, 0 refused",
   and the desk lists the plots. A second run reports them as updated.
4. Turn on aeroplane mode once the sheet shows **Save N plots**, then tap it: all are waiting. Turn it off and open
   DuomoGrid; they are sent.
5. Share again, tap **Save N plots** and press home before it finishes. Open DuomoGrid: every available plot is there.
6. Share one plot page and one exposé from another portal: each is saved without a press, as before.

## Check the connection (manual)

CI starts no device. On a paired phone:

1. Close the app and open it: the desk fills the screen, and no bar flashes on the way. **Settings** shows **This
   phone** with the version, the server and the number of waiting listings. **Change connection** opens the server
   step with the current address; **Cancel** returns.
2. Sign out (or let the session end) behind a sign-in proxy, or change `INGEST_TOKEN` without one: the bar with
   **Connection** is there on the sign-in page or card, and gone once the desk is back.
3. Stop the server and open the app: **The server does not answer** with the host name. **Try again** brings the desk
   back once the server runs; **Change connection** opens the server step.
4. Pair with a server from before the **This phone** card: the bar appears after about five seconds.
5. In aeroplane mode share a listing, then open the app against a running server: the waiting number on **This phone**
   follows the outbox.

## Check the QR code (manual)

CI starts no device and has no camera. On a phone with Play services that is not paired:

1. On the address step tap **Scan a QR code**: the scanner opens without asking for the camera permission. Go back:
   the step is as before.
2. Scan the code from the desk's **Connect a phone**: the step shows the address and host name, and nothing happens
   until **Continue**, which opens the desk.
3. Scan any other QR code: **This is not a DuomoGrid code.**
4. Scan a code, wait five minutes, tap **Continue**: the code has expired, and nothing is stored.

## Check photos and PDFs (manual)

CI starts no device. On a paired phone, open a listing, go to its **Visit** tab and then:

1. Tap the file input of **Add photos or PDFs**, choose two photos in the picker: both upload.
2. Tap it again, take one photo with the camera and confirm it: it uploads. Android asks for no camera permission.
3. Tap it again and go back without choosing. Tap it once more: the picker opens again.
4. Add a PDF, then tap **Open** on it: a PDF app shows it. On a phone without one, a message says so.

## Behind a sign-in proxy

When the server sits behind a forward-auth proxy (such as Authentik or Authelia), the app asks for no token. The
first launch shows the proxy's sign-in page inside the app. Once you sign in and the desk loads on the
paired origin, the app fetches the ingest token from `/auth/pair` using your sign-in session cookie, stores it in
`EncryptedSharedPreferences`, reloads the desk in bearer mode, and flushes any queued listings. Share capture uses that
stored token; if you share before signing in, the app asks you to open DuomoGrid and sign in first.

If the server does not hand out its token, go to **Settings**, **This phone**, **Change connection** and then **Enter a token instead**. The check of that token
(`POST /auth/pair` with it) has to get through the proxy, as saving a listing does.

## Install and update with Obtainium

Every GitHub release after v0.1.7 carries a signed APK, `duomogrid-android-<version>.apk`, and its `.sha256` file.
[Obtainium](https://github.com/ImranR98/Obtainium) installs it and offers each new release as an update:

1. In Obtainium, add an app with the source URL `https://github.com/s3ntin3l8/DuomoGrid`.
2. Set the APK filter regular expression to `duomogrid-android-.*\.apk$`, so only the Android app is picked from the
   release assets.
3. Install, then pair as in step 2 of "Install on a phone".

A phone that has a debug build must uninstall it once, because the signatures differ, and pair again. Uninstalling
also deletes the outbox, so let queued saves go out first.

## The WebView fixture test (manual)

`app/src/androidTest/.../ExtractFixtureTest.kt` loads saved exposés from `test/extension/fixtures/` into a real
WebView, runs the bundled `extract.js` exactly as the share screen does, and checks the result the Vitest suite
asserts for the same fixtures. It needs an emulator or a phone, which CI does not start, so run it by hand after
changing `extension/extract.js` or the capture code:

```sh
emulator -avd <an API 29+ AVD> -no-window -no-audio &   # or connect a phone
cd android && ./gradlew connectedDebugAndroidTest
```

## Trying it against a local server

Run the server with an `INGEST_TOKEN` on your machine and forward the port into the emulator with
`adb reverse tcp:3000 tcp:3000`, then pair with `http://localhost:3000`. Use `localhost` rather than `10.0.2.2`: the
desk's content security policy upgrades its own asset requests to https on any other plain-http host, and the desk
then stays blank.
