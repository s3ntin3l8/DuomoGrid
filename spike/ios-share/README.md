# iOS share-capture spike (#67)

Throwaway. This branch (`spike/67-ios-share-capture`) is never merged. The results are on issue #67.

A host app (`DuomoSpike`) and a Share extension (`DuomoGrid`) that run the repo's **unchanged**
`extension/extract.js`. `scripts/copy-extract.sh` copies it into both bundles at build time. There is
no second parser.

- **Safari path (item 1).** `NSExtensionJavaScriptPreprocessingFile` = `Preprocess.js`, which is
  `extract.js` followed by `ShareExtension/preprocess-wrapper.js`. Safari runs it on the open page
  and hands the extension `JSON.stringify(duomoExtract(document, location.href))`. Nothing is
  reloaded.
- **URL path (item 2).** With only a `public.url` (or text with a link), the extension opens the URL
  in a **visible** `WKWebView`, evaluates `extract.js` in `.defaultClient` (an isolated world, like
  a Chrome content script) at `didFinish` and then once a second for 15 s, and has a **Capture**
  button for after the user got past a wall. A result counts only when it has a price or a living
  area. `ok: true` alone is not enough, because IS24's bot-check interstitial also returns `ok`
  (see the issue).
- **Save (item 3).** `POST /listings` with `Authorization: Bearer`, using the body that
  `extension/popup.js` sends (`result.listing`). The **Save again** button repeats it.
- The host app's **Share link** button shares a bare URL, the way a portal app does, so the
  extension gets no preprocessing result. **Open here** runs the same web-view capture in-app.

## Run

```sh
brew install xcodegen
cp Config.xcconfig.example Config.xcconfig   # set DUOMO_TOKEN; never commit it
xcodegen generate
xcodebuild -project DuomoSpike.xcodeproj -scheme DuomoSpike \
  -destination 'platform=iOS Simulator,name=iPhone 17' -derivedDataPath build/dd build
xcrun simctl install booted build/dd/Build/Products/Debug-iphonesimulator/DuomoSpike.app
xcrun simctl launch booted dev.duomogrid.spike -url "https://www.immowelt.de/expose/…"
```

Server, from the repo root: `PORT=3100 INGEST_TOKEN=… make dev`. Port 3100, because on the spike
Mac `127.0.0.1:3000` was already taken by another local service. Logs:
`xcrun simctl spawn booted log stream --predicate 'subsystem == "dev.duomogrid.spike"'`.
On a device, `DUOMO_SERVER_HOST` must be the Mac's LAN address, not `localhost`.
Simulator builds are ad-hoc signed (`CODE_SIGN_IDENTITY = -`). A device build needs a team (#73).
