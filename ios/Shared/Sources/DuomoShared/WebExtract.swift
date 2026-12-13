import WebKit

extension WKWebView {
    /// Run the unchanged `extract.js` on the loaded page, in an isolated world like a Chrome content script: the
    /// page's own JavaScript cannot see or override it.
    @MainActor
    public func duomoExtract(source: String) async -> Extraction {
        do {
            let value = try await callAsyncJavaScript(
                ExtractScript.body(source: source), arguments: [:], in: nil, contentWorld: .defaultClient
            )
            return Extraction.parse(value as? String)
        } catch {
            return .refused(Extraction.unreadable)
        }
    }
}
