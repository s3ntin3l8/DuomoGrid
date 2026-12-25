
/* Appended to extension/extract.js to form Preprocess.js (ios/scripts/sync-extract.sh). Safari runs it on the page
   that is already open: nothing is reloaded or fetched. */
var ExtensionPreprocessingJS = {
  run: function (args) {
    var result;
    try {
      // As `isAreaPage` in extension/area.js: a development area (`/<town>/<area>`) lists several plots.
      var area = /^https:\/\/(www\.)?baupilot\.com\/[^/?#]+\/[^/?#]+\/?([?#]|$)/.test(location.href);
      var read = area ? globalThis.duomoExtractArea : globalThis.duomoExtract;
      result = JSON.stringify(read(document, location.href));
    } catch (error) {
      result = JSON.stringify({ ok: false, reason: "This page cannot be read." });
    }
    // A JSON string, because the property-list bridge cannot carry null values.
    args.completionFunction({ result: result });
  },
};
// Safari looks this name up as a global; nothing in this file calls it.
globalThis.ExtensionPreprocessingJS = ExtensionPreprocessingJS;
