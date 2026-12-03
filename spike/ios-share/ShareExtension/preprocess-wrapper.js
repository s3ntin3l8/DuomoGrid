
/* Appended after extension/extract.js to form Preprocess.js (see scripts/copy-extract.sh).
   Safari runs this on the page that is already open: nothing is reloaded or fetched. */
var ExtensionPreprocessingJS = {
  run: function (args) {
    var started = Date.now();
    var result;
    try {
      result = JSON.stringify(globalThis.duomoExtract(document, location.href));
    } catch (error) {
      result = JSON.stringify({ ok: false, reason: "duomoExtract threw: " + String(error) });
    }
    // A JSON string, because the plist bridge cannot carry null values.
    args.completionFunction({ result: result, href: location.href, ms: Date.now() - started });
  },
  finalize: function () {},
};
