
/* Appended to extension/extract.js to form Preprocess.js (ios/scripts/sync-extract.sh). Safari runs it on the page
   that is already open: nothing is reloaded or fetched. */
var ExtensionPreprocessingJS = {
  run: function (args) {
    var result;
    try {
      result = JSON.stringify(globalThis.duomoExtract(document, location.href));
    } catch (error) {
      result = JSON.stringify({ ok: false, reason: "This page cannot be read." });
    }
    // A JSON string, because the property-list bridge cannot carry null values.
    args.completionFunction({ result: result });
  },
};
// Safari looks this name up as a global; nothing in this file calls it.
globalThis.ExtensionPreprocessingJS = ExtensionPreprocessingJS;
