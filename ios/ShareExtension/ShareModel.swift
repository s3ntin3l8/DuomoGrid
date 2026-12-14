import DuomoShared
import Foundation
import WebKit

/// One run of the share sheet: read the payload, capture the listing, save it.
@MainActor
final class ShareModel: NSObject, ObservableObject {
    @Published private(set) var status = "Reading…"
    /// Messages about listings that were waiting in the outbox.
    @Published private(set) var outboxNote: String?
    /// Set when a shared link has to be loaded. The view shows it: a portal may want a consent or a check.
    @Published private(set) var webView: WKWebView?
    @Published private(set) var canCapture = false

    private let keychain: KeychainStore
    private let outbox: Outbox
    private let sinkFactory: (Pairing) -> ListingSink
    private let completeRequest: () -> Void
    private var closed = false
    private var pairing: Pairing?
    private var session = CaptureSession()
    private var loop: Task<Void, Never>?

    private let extractSource: String = Bundle.main.url(forResource: "extract", withExtension: "js")
        .flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""

    init(
        keychain: KeychainStore = AppGroup.keychain,
        outbox: Outbox = AppGroup.outbox,
        sinkFactory: @escaping (Pairing) -> ListingSink = { ServerSink(pairing: $0) },
        completeRequest: @escaping () -> Void
    ) {
        self.keychain = keychain
        self.outbox = outbox
        self.sinkFactory = sinkFactory
        self.completeRequest = completeRequest
    }

    func done() {
        close()
        completeRequest()
    }

    /// The sheet is gone. iOS may keep the process, so a running capture must not save afterwards. A save already
    /// under way is in the outbox.
    func close() {
        closed = true
        loop?.cancel()
        webView?.stopLoading()
    }

    func start(_ providers: [NSItemProvider]) {
        pairing = keychain.load()
        guard let pairing else {
            status = "DuomoGrid is not paired yet. Open the DuomoGrid app, enter your server and token, then share again."
            return
        }
        guard !pairing.token.isEmpty else {
            status = "DuomoGrid is not signed in yet. Open the DuomoGrid app, sign in, then share again."
            return
        }
        Task {
            let report = await outbox.flush(through: sinkFactory(pairing))
            outboxNote = report.summary
        }
        Task {
            switch await SharedPayload.read(providers) {
            case .page(.listing(let listing)):
                await save(listing)
            case .page(.refused(let reason)):
                status = reason
            case .link(let url):
                load(url)
            case .unusable(let message):
                status = message
            }
        }
    }

    private func load(_ url: URL) {
        let view = WKWebView(frame: .zero)
        view.navigationDelegate = self
        webView = view
        canCapture = true
        status = "Loading the exposé…"
        view.load(URLRequest(url: url))
    }

    func capture() {
        guard session.beginEvaluation() else { return }
        Task { await evaluate(manual: true) }
    }

    private func evaluate(manual: Bool) async {
        guard let webView else { return }
        let extraction = await webView.duomoExtract(source: extractSource)
        await act(session.result(extraction, manual: manual))
    }

    private func startLoop() {
        loop?.cancel()
        loop = Task {
            while !Task.isCancelled, session.isLooping {
                if session.beginEvaluation() {
                    await evaluate(manual: false)
                } else {
                    await act(session.tickSkipped())
                }
                try? await Task.sleep(for: .seconds(1))
            }
        }
    }

    private func act(_ next: CaptureSession.Next) async {
        guard !closed else { return }
        switch next {
        case .save(let listing):
            canCapture = false
            await save(listing)
        case .retry:
            status = "Waiting for the exposé… If the page asks, decline cookies or solve the check."
        case .gaveUp(let reason):
            status = "Not saved: \(reason)\nDeal with anything on the page, then tap Capture."
        case .refused(let reason):
            status = "Not saved: \(reason)"
        case .ignore:
            break
        }
    }

    private func save(_ listing: Listing) async {
        guard let pairing, !pairing.token.isEmpty else { return }
        let summary = "\(listing.title)\n\(listing.priceText)"
        status = "Saving…\n\(summary)"
        switch await outbox.submit(listing, through: sinkFactory(pairing)) {
        case .saved(let created):
            status = "\(created ? "Saved" : "Updated")\n\(summary)"
        case .retry(let reason):
            status = "Queued: \(reason) It is sent the next time you open DuomoGrid or share.\n\(summary)"
        case .rejected(_, let message):
            offerCapture()
            status = "Not saved: \(message)"
        case .notStored(let reason):
            offerCapture()
            let lost = "It could not be stored on this iPhone either. Share it again later."
            status = "Not saved: \(reason) \(lost)\n\(summary)"
        }
    }

    /// Nothing was saved, so a loaded page may be captured again.
    private func offerCapture() {
        session.saveRejected()
        canCapture = webView != nil
    }
}

extension ShareModel: WKNavigationDelegate {
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction
    ) async -> WKNavigationActionPolicy {
        // A portal's app links and custom schemes go nowhere.
        let scheme = navigationAction.request.url?.scheme?.lowercased() ?? ""
        return ["http", "https", "about", "blob", "data"].contains(scheme) ? .allow : .cancel
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        session.pageStarted()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if session.pageFinished() { startLoop() }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        // A cancelled navigation is the policy above, or a redirect replacing the load.
        if (error as NSError).code == NSURLErrorCancelled { return }
        status = "The page did not load: \(error.localizedDescription)"
    }
}
