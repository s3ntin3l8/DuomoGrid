# Android share-capture spike (#75)

Throwaway. Never merged, no PR. The results are in the #75 comment.

A single activity (`ShareActivity`) that:
- receives `ACTION_SEND` / `text/plain` and logs the whole intent (tag `DUOMO`)
- loads the first URL in the shared text in a **visible** `WebView` (JavaScript and DOM storage on)
- at `onPageFinished`, and then once a second for up to 20 s, evaluates the repo's unchanged
  `extension/extract.js` and then `JSON.stringify(duomoExtract(document, location.href))`
- POSTs `result.listing` to `POST /listings` with `Authorization: Bearer <token>`, as `extension/popup.js` does
- **never posts** a result whose `priceEur`, `coldRentEur`, `livingAreaM2`, `plotAreaM2` and `rooms` are all
  null (the IS24 "Gleich geht's weiter" bot check and the Immowelt block page, #74). It keeps evaluating instead.
- has **Open** (load the URL in the field), **Capture** (evaluate again after the user dealt with a wall) and
  **Save again** (repeat POST, for the 200 / `created: false` check)

`extract.js` is copied into the APK's assets at build time (`copyExtract` in `app/build.gradle.kts`). There is no
second parser.

## Run

Requires JDK 17+ (tested with 21) and the Android SDK (platform 35).

```sh
cp local.properties.example local.properties   # gitignored: sdk.dir, duomo.server, duomo.token
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb logcat -s DUOMO:I
```

Run the server on the host, for example
`PORT=3110 INGEST_TOKEN=<token> DATABASE_URL=file:/tmp/spike.db make dev`. The emulator reaches it at
`http://10.0.2.2:3110`. Cleartext HTTP is allowed in the manifest for this spike only.

Then share an exposé from the ImmoScout24 app, the Immowelt app or Chrome, and pick **DuomoGrid**.
