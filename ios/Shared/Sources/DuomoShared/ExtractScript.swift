import Foundation

public enum ExtractScript {
    /// A baupilot.com development-area page (`/<town>/<area>`), as a JavaScript regular expression. A copy of
    /// `isAreaPage` in `extension/area.js`; `ShareExtension/preprocess-wrapper.js` holds another.
    static let areaPage = #"/^https:\/\/(www\.)?baupilot\.com\/[^\/?#]+\/[^\/?#]+\/?([?#]|$)/"#

    /// The function body `WKWebView.callAsyncJavaScript` runs: the unchanged `extract.js`, then
    /// `duomoExtractArea` on an area page and `duomoExtract` anywhere else, as a JSON string. A script error reads as
    /// a refusal.
    public static func body(source: String) -> String {
        """
        try {
        \(source)
        ;const read = \(areaPage).test(location.href) ? globalThis.duomoExtractArea : globalThis.duomoExtract;
        return JSON.stringify(read(document, location.href));
        } catch (error) {
        return JSON.stringify({ ok: false, reason: "\(Extraction.unreadable)" });
        }
        """
    }
}
