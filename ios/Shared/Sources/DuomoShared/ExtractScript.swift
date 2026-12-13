import Foundation

public enum ExtractScript {
    /// The function body `WKWebView.callAsyncJavaScript` runs: the unchanged `extract.js`, then
    /// `duomoExtract(document, location.href)` as a JSON string. A script error reads as a refusal.
    public static func body(source: String) -> String {
        """
        try {
        \(source)
        ;return JSON.stringify(globalThis.duomoExtract(document, location.href));
        } catch (error) {
        return JSON.stringify({ ok: false, reason: "\(Extraction.unreadable)" });
        }
        """
    }
}
